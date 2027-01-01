/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test");
const assert = require("node:assert/strict");
const {readFileSync} = require("node:fs");
const ts = require("typescript");
const vm = require("node:vm");
const React = require("react"), jsx = require("react/jsx-runtime");
const pricing = require("./functions/pricing-estimate");
const locationPrivacy=load("src/lib/location-privacy.ts");
const locationFields=load("src/lib/listing-location-fields.ts",{"./location-privacy":locationPrivacy});
const rvCompatibility = (() => {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(readFileSync("src/lib/rv-compatibility.ts", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText, { exports });
  return exports;
})();

function load(file, dependencies={},globals={}) {
  const exports={};
  vm.runInNewContext(ts.transpileModule(readFileSync(file,"utf8"),{
    compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true},
  }).outputText,{exports,console,...globals,require:name=>{
    if(!(name in dependencies))throw new Error(`Unexpected dependency ${name}`);
    return dependencies[name];
  }},{filename:file});
  return exports;
}
const types=load("src/lib/listing-types.ts");
const amenities=load("src/lib/stay-amenities.ts",{"./listing-types":types});
const photos=load("src/lib/listing-photos.ts",{}, {URL});
const location=load("src/lib/listing-location.ts");
const discovery=load("src/lib/unique-stays.ts",{
  "./listing-types":types,"./stay-amenities":amenities,"./listing-photos":photos,"./listing-location":location,
});
const plain=value=>JSON.parse(JSON.stringify(value));
const textContent=value=>{
  if(value===null||value===undefined||typeof value==="boolean")return "";
  if(typeof value==="string"||typeof value==="number")return String(value);
  if(Array.isArray(value))return value.map(textContent).join("");
  return value.props?textContent(value.props.children):"";
};
const accommodation=(overrides={})=>({...plain(types.EMPTY_ACCOMMODATION),maxGuests:4,beds:{single:0,double:0,queen:1,king:0,bunk:1,sofa:0},
  rvType:"Travel trailer",rvLengthFt:28,...overrides});
const listing=(type="cabin",overrides={})=>({
  listingType:type,hostId:"host",title:"Local demo accommodation",city:"Austin",state:"TX",publicPrivacyVersion:1,
  description:"Local fixture description, not live inventory.",price:90,pricingType:"Night",
  accommodation:accommodation(),stayAmenities:{wifi:"shared",bathroom:"private",fullKitchen:"private"},...overrides,
});
test("canonical types never convert legacy or unknown inventory into accommodation",()=>{
  assert.equal(types.listingType(undefined),null);assert.equal(types.listingType("RV_PROVIDED"),null);
  for(const type of ["host_rv","mobile_home","cabin"])assert.equal(types.isAccommodation(type),true);
  for(const type of ["rv_space","land_space",null,"legacy","RV_PROVIDED"])assert.equal(types.isAccommodation(type),false);
  assert.equal(discovery.normalizeUniqueStay("old",{title:"RV space",maxLengthFt:35}),null);
  assert.equal(discovery.normalizeUniqueStay("space",listing("rv_space")),null);
});
test("studio accommodations, guest boundaries, bathrooms, beds and time windows validate",()=>{
  for(const type of ["host_rv","mobile_home","cabin"])assert.equal(types.validateAccommodation(accommodation(),type),null);
  for(const value of [0,31,1.5,NaN,Infinity])assert.ok(types.validateAccommodation(accommodation({maxGuests:value}),"cabin"));
  assert.equal(types.validateAccommodation(accommodation({maxGuests:1,bedrooms:0,bathrooms:.5}),"host_rv"),null);
  assert.equal(types.validateAccommodation(accommodation({maxGuests:30}),"cabin"),null);
  for(const patch of [{bedrooms:-1},{sleepingAreas:0},{bathrooms:.3},{beds:{single:0,double:0,queen:0,king:0,bunk:0,sofa:0}},
    {checkInFrom:"25:00"},{checkInFrom:"17:00",checkInTo:"14:00"},{rvLengthFt:0},{rvType:""}]) {
    assert.ok(types.validateAccommodation(accommodation(patch),"host_rv"),JSON.stringify(patch));
  }
});
test("amenity normalization separates private/shared, explicit absence and unknown; no unrelated utility inference",()=>{
  const normalized=amenities.normalizeStayAmenities({hookups:"Full",water:"Yes",sewer:"Yes",wifi:true,bathrooms:true,showers:false,
    stayAmenities:{wifi:"shared",bathroom:"private",smokeAlarm:"verified",oven:"not_applicable"}});
  assert.equal(normalized.wifi,"shared");assert.equal(normalized.bathroom,"private");
  assert.equal(normalized.shower,"unavailable");assert.equal(normalized.heating,"unknown");
  assert.equal(normalized.smokeAlarm,"unknown");assert.equal(normalized.oven,"not_applicable");
  assert.equal(normalized.connectedPower,"unknown");assert.equal(normalized.potableWater,"unknown");
  assert.equal(normalized.sewerConnection,"unknown");
  assert.equal(amenities.amenityAvailable("unknown"),false);
  assert.equal(amenities.amenityAvailable("private"),true);
  assert.deepEqual(plain(amenities.amenityProjections({wifi:"shared",bathroom:"unavailable",picnicTable:"unknown"})),{wifi:true,bathrooms:false});
});
test("declared capacity, URL filters, shared/private options and missing prices are accurate",()=>{
  const stay=discovery.normalizeUniqueStay("one",listing("cabin"));
  const url=new URLSearchParams("q=Austin&type=cabin&guests=4&amenity=wifi");
  const filter=discovery.readStayFilters(url);
  assert.equal(discovery.matchesUniqueStay(stay,filter),true);
  assert.equal(discovery.matchesUniqueStay(stay,{...filter,privateOnly:true}),false);
  assert.equal(discovery.matchesUniqueStay(stay,{...filter,guests:5}),false);
  assert.equal(discovery.matchesUniqueStay(discovery.normalizeUniqueStay("unknown",listing("cabin",{accommodation:{}})),filter),false);
  assert.equal(discovery.matchesUniqueStay(stay,{...filter,amenities:["heating"]}),false);
  assert.equal(discovery.matchesUniqueStay(discovery.normalizeUniqueStay("bad",listing("cabin",{stayAmenities:{wifi:"not_applicable"}})),filter),false);
  assert.equal(discovery.matchesUniqueStay(stay,{...filter,type:"host_rv"}),false);
  const dormantUtilities=discovery.normalizeUniqueStay("changed",listing("cabin",{stayAmenities:{connectedPower:"available"}}));
  assert.equal(discovery.matchesUniqueStay(dormantUtilities,{...filter,amenities:["connectedPower"]}),false);
  const actualUtilities=discovery.normalizeUniqueStay("rv",listing("host_rv",{stayAmenities:{connectedPower:"available"}}));
  assert.equal(discovery.matchesUniqueStay(actualUtilities,{...filter,type:"host_rv",amenities:["connectedPower"]}),true);
  assert.equal(discovery.normalizeUniqueStay("missing",listing("cabin",{price:undefined,pricingType:undefined})).price,null);
  assert.equal(types.accommodationRate({price:90}).label,"");
  assert.equal(types.accommodationRate({price:Infinity,pricingType:"Night"}).price,null);
  assert.equal(types.accommodationRate({pricePerNight:90}).label,"night");
  assert.equal(discovery.readStayFilters(new URLSearchParams("guests=NaN&amenity=madeup")).guests,0);
  assert.equal(discovery.readStayFilters(new URLSearchParams("guests=NaN&amenity=madeup")).amenities.length,0);
  assert.match(types.sleepingLabel(stay.raw),/1 queen/);
});
test("nightly estimates have no RV premium; weekly/monthly/unknown periods never multiply by nights",()=>{
  assert.equal(types.inquiryEstimate(90,"Night",3),270);
  assert.equal(types.inquiryEstimate(0,"night",2),0);
  for(const period of ["Weekly","Monthly","week","month","unknown"])assert.equal(types.inquiryEstimate(90,period,3),null);
  assert.equal(types.inquiryEstimate(NaN,"Night",3),null);
  assert.equal(types.inquiryBookingType("host_rv"),"RV_PROVIDED");
  assert.equal(types.inquiryBookingType("land_space"),"LAND");
  assert.equal(types.inquiryNights("2026-10-31","2026-11-02"),2);
  assert.equal(types.inquiryNights("2026-02-30","2026-03-02"),0);
  assert.equal(types.inquiryNights("2099-01-04","2099-01-01"),0);
});
test("nested edits preserve untouched/unknown legacy fields instead of replacing whole maps",()=>{
  const initial={listingType:"cabin",title:"Original",accommodation:accommodation(),stayAmenities:{wifi:"unknown",bathroom:"shared"}};
  const next={...initial,title:"Edited",accommodation:{...initial.accommodation,beds:{...initial.accommodation.beds,queen:2}},stayAmenities:{...initial.stayAmenities,bathroom:"private"}};
  assert.deepEqual(plain(types.listingFieldEdits(initial,next)),{title:"Edited","accommodation.beds.queen":2,"stayAmenities.bathroom":"private"});
  assert.deepEqual(plain(types.listingFieldEdits(initial,initial)),{});
  assert.deepEqual(
    plain(types.listingFieldEdits({listingType:"rv_space"},{listingType:"cabin",stayAmenities:{}})),
    {listingType:"cabin",stayAmenities:{}}
  );
});

function nodes(tree,predicate) {
  if(!tree||typeof tree!=="object")return [];
  if(Array.isArray(tree))return tree.flatMap(child=>nodes(child,predicate));
  return [...(predicate(tree)?[tree]:[]),...nodes(tree.props?.children,predicate)];
}
function harness(file,dependencies,globals={}) {
  const slots=[];let index=0,effects=[];
  const hooks={...React,
    useState:initial=>{const slot=index++;if(!(slot in slots))slots[slot]=typeof initial==="function"?initial():initial;
      return [slots[slot],value=>{slots[slot]=typeof value==="function"?value(slots[slot]):value;}];},
    useRef:initial=>{const slot=index++;return slots[slot]??(slots[slot]={current:initial});},
    useMemo:(callback,deps)=>{const slot=index++;if(!slots[slot]||deps.some((v,i)=>!Object.is(v,slots[slot].deps[i])))slots[slot]={deps,value:callback()};return slots[slot].value;},
    useEffect:(callback,deps)=>{const slot=index++;if(!slots[slot]||deps.some((v,i)=>!Object.is(v,slots[slot].deps[i])))effects.push(()=>{
      slots[slot]?.cleanup?.();slots[slot]={deps,cleanup:callback()};
    });},
  };
  const loaded=load(file,{react:hooks,"react/jsx-runtime":jsx,...dependencies},globals);
  return {module:loaded,render:props=>{index=0;effects=[];return loaded.default(props);},flush:()=>effects.forEach(f=>f()),dispose:()=>slots.forEach(slot=>slot?.cleanup?.())};
}
const tick=async()=>{for(let i=0;i<30;i++)await Promise.resolve();};
test("shared host form supports each type, preserves photos/prices and dormant fields through type switches",async()=>{
  let submitted;
  const h=harness("src/app/components/HostListingForm.tsx",{
    "./HostLocationPicker":()=>null,"./ListingPhotoEditor":()=>null,"./AccommodationFields":()=>null,
    "./stayFields.module.css":{},
    "@/lib/firebase":{auth:{currentUser:{emailVerified:true}}},
    "@/lib/listing-types":types,"@/lib/stay-amenities":amenities,"@/lib/pricing-estimate":pricing,
    "@/lib/rv-compatibility":rvCompatibility,
    "@/lib/location-privacy":locationPrivacy,
    "@/lib/listing-location-fields":locationFields,
  });
  const base={...h.module.DEFAULT_LISTING_FORM_VALUES,title:"Demo",city:"Austin",stateCode:"TX",description:"A demo accommodation description.",
    accommodation:accommodation(),stayAmenities:{wifi:"private"},price:123};
  const props={initialValues:base,saving:false,status:"",submitLabel:"Save",savingLabel:"Saving",photoOwnerId:"host",onComplete:()=>{},
    onSubmit:async values=>{submitted=values;return undefined;}};
  let tree=h.render(props);
  for(const type of ["cabin","mobile_home","host_rv","rv_space"]) {
    nodes(tree,node=>node.props.id==="listing-offering-type")[0].props.onChange({target:{value:type}});
    tree=h.render(props);
    assert.equal(nodes(tree,node=>node.props.id==="listing-max-length").length,type==="rv_space"?1:0);
    await nodes(tree,node=>node.type==="button"&&node.props.children==="Save")[0].props.onClick();
    assert.equal(submitted.listingType,type);assert.equal(submitted.price,123);
    assert.equal(submitted.accommodation.maxGuests,4);assert.equal(submitted.maxLengthFt,35);
    const fields=h.module.buildListingFields(submitted);
    assert.equal("hostId" in fields,false);assert.equal("photos" in fields,false);
    assert.equal("privateAccessInstructions" in fields,false);
    assert.equal("maxLengthFt" in fields,type==="rv_space");
  }
  const withPrivateInstructions={...base,privateAccessInstructions:"Use gate code 4821."};
  assert.equal("privateAccessInstructions" in h.module.buildListingFields(withPrivateInstructions),false);
  assert.match(h.module.validateListingForm({...base,privateAccessInstructions:"x".repeat(2001)}),/Private arrival instructions/);
  const privateInstructions={...rvCompatibility.EMPTY_RV_COMPATIBILITY,accessInstructions:"Private gate code"};
  assert.match(h.module.validateListingForm({...base,listingType:"rv_space",rvCompatibility:privateInstructions}),/Private arrival instructions/);
  assert.equal(h.module.buildListingFields({...base,listingType:"rv_space",rvCompatibility:privateInstructions}).rvCompatibility.accessInstructions,"");
});
test("booking panel validates offering and submits trusted inquiry inputs",async()=>{
  let inquiries=[],current=listing("cabin",{pricingType:"Weekly",price:400});
  const h=harness("src/app/listings/[id]/bookingpaneltemp.tsx",{
    "next/navigation":{useRouter:()=>({push:()=>{}})},"@/lib/auth-context":{useAuth:()=>({user:{uid:"guest",emailVerified:true}})},
    "@/lib/firebase":{db:{}},"@/lib/listing-types":types,"./listingdetail.module.css":{},
    "@/lib/pricing-estimate":pricing,
    "@/lib/cancellation-policy":{CANCELLATION_POLICY_SUMMARY:"Interim cancellation policy",CANCELLATION_POLICY_VERSION:"phase2-inquiry-v1"},
    "@/lib/format":{formatUsdFromDollars:(amount)=>typeof amount==="number"?`$${amount.toFixed(2)}`:"N/A"},
    "@/lib/inventory":{fetchAvailability:async()=>[{listingId:"demo",status:"requires_host_confirmation",availableCount:0,
      resources:[],confirmedAt:null,propertyTimeZone:null,checkedAt:"2099-01-01T00:00:00.000Z"}],
      createBookingInquiry:async data=>{inquiries.push(data);return data.bookingId;}},
    "firebase/firestore":{collection:()=>({}),doc:()=>({id:"generated-booking"}),getDoc:async()=>({exists:()=>true,data:()=>current})},
  });
  const pricingDetails=pricing.normalizePricingDetails({...pricing.normalizePricingDetails(null),electricityMode:"capped",
    includedElectricityKwh:20,electricityRatePerKwh:.3,refundableDeposit:250,cleaningFee:35,mandatoryFee:12,mandatoryFeeLabel:"Site setup"});
  current=listing("cabin",{pricingType:"Weekly",price:400,pricing:pricingDetails});
  const props={listingId:"demo",hostId:"host",nightlyPrice:400,priceLabel:"week",pricing:pricingDetails,petsAllowed:false,listingType:"cabin",accommodation:accommodation()};
  let tree=h.render(props);
  assert.equal(nodes(tree,node=>node.props.label==="🚌 RV Provided").length,0);
  for(const [id,value] of [["booking-check-in","2099-01-01"],["booking-check-out","2099-01-04"],["booking-guests","5"]]) {
    nodes(tree,node=>node.props.id===id)[0].props.onChange({target:{value}});tree=h.render(props);
  }
  const submit=()=>nodes(tree,node=>node.type==="button"&&node.props.children==="Request Booking")[0].props.onClick();
  const policyCheckbox=()=>nodes(tree,node=>node.type==="input"&&node.props.type==="checkbox")[0];
  await submit();assert.equal(inquiries.length,0);
  nodes(tree,node=>node.props.id==="booking-guests")[0].props.onChange({target:{value:"4"}});
  tree=h.render(props);assert.match(JSON.stringify(tree),/Rent total to be confirmed by host/);
  nodes(tree,node=>node.props.id==="booking-check-out")[0].props.onChange({target:{value:"2099-01-08"}});
  tree=h.render(props);
  const summary=textContent(tree);
  assert.match(summary,/Base rent \(1 week\): \$400\.00/);
  assert.match(summary,/Cleaning fee: \$35\.00/);
  assert.match(summary,/Site setup: \$12\.00/);
  assert.match(summary,/Estimated known charges:.*\$447\.00/);
  assert.match(summary,/Electricity includes up to 20 kWh\/night/);
  assert.match(summary,/Refundable deposit, separate from estimate: \$250\.00/);
  assert.match(summary,/this is not a final quote/);
  const policy=policyCheckbox();
  policy.props.onChange({target:{checked:true}});
  tree=h.render(props);
  await Promise.all([submit(),submit()]);assert.equal(inquiries.length,1);
  assert.equal(inquiries[0].guestCount,4);assert.equal(inquiries[0].listingType,"cabin");
  assert.equal(inquiries[0].bookingType,"RV_PROVIDED");assert.equal(inquiries[0].listingId,"demo");
  current=listing("host_rv");
  tree=h.render(props);await submit();assert.equal(inquiries.length,1);
});
test("unique workspace uses only accommodation query, error/retry and real empty states; URL drives categories",async()=>{
  let params="type=cabin&guests=4",fail=true,captured;
  const h=harness("src/app/unique-stays/workspace.tsx",{
    "next/image":"img","next/link":"a","next/navigation":{useSearchParams:()=>new URLSearchParams(params)},
    "@/lib/firebase":{db:{}},"@/lib/listing-types":types,"@/lib/unique-stays":discovery,"@/lib/stay-amenities":amenities,
    "@/lib/listing-location":location,"../components/ListingPhoto":()=>null,"../components/ListingRating":()=>null,
    "../components/useListingRatings":()=>({ratings:{},retry:()=>{}}),"../components/authnav":()=>null,
    "./uniqueStays.module.css":{},
    "firebase/firestore":{collection:(_,name)=>name,where:(...args)=>args,query:(...args)=>args,
      getDocsFromServer:async query=>{captured=query;if(fail)throw new Error("offline");return {docs:[]};}},
  },{URLSearchParams});
  let tree=h.render({});assert.match(JSON.stringify(tree),/Loading Unique Stays/);h.flush();await tick();
  tree=h.render({});assert.equal(nodes(tree,node=>node.props.role==="alert").length,1);
  assert.deepEqual(plain(captured),["listings",["publicPrivacyVersion","==",1],["listingType","in",["host_rv","mobile_home","cabin"]]]);
  fail=false;nodes(tree,node=>node.type==="button"&&node.props.children==="Retry listings")[0].props.onClick();
  tree=h.render({});h.flush();await tick();tree=h.render({});
  assert.match(JSON.stringify(tree),/No matching Unique Stays yet/);
  const cabin=nodes(tree,node=>node.type==="a"&&node.props.children==="Cabins")[0];
  assert.equal(cabin.props["aria-current"],"page");assert.match(cabin.props.href,/guests=4/);
  params="type=host_rv&guests=2";tree=h.render({});
  assert.equal(nodes(tree,node=>node.type==="a"&&node.props.children==="Host-provided RVs")[0].props["aria-current"],"page");
  h.dispose();
});
test("detail accommodation has declared beds, shared/private amenity labels and honest unknowns",()=>{
  const {renderToStaticMarkup}=require("react-dom/server");
  const Amenities=load("src/app/components/StayAmenities.tsx",{"react/jsx-runtime":jsx,"@/lib/stay-amenities":amenities,"./stayFields.module.css":{}}).default;
  const Details=load("src/app/components/AccommodationDetails.tsx",{
    "react/jsx-runtime":jsx,"@/lib/listing-types":types,"./StayAmenities":Amenities,"../listings/[id]/listingdetail.module.css":{},
  }).default;
  const html=renderToStaticMarkup(React.createElement(Details,{data:listing()}));
  assert.match(html,/Studio/);assert.match(html,/1 queen/);assert.match(html,/Private \/ in-unit/);
  assert.match(html,/Shared/);assert.match(html,/Not provided/);assert.match(html,/not RVNB inspections/);
  assert.doesNotMatch(html,/Full hookups|Max RV length/);
});
test("host requests and traveler trips retain offering/guests without turning unknown totals into zero",()=>{
  const {renderToStaticMarkup}=require("react-dom/server");
  const Panel=load("src/app/components/HostBookingRequestsPanel.tsx",{
    "react/jsx-runtime":jsx,"next/link":"a","@/lib/listing-types":types,"./hostDashboard.module.css":{},
  }).default;
  const row={id:"demo",listingTitle:"Demo cabin",listingType:"cabin",guestCount:4,guestLabel:"Guest request",
    checkInLabel:"Jan 1",checkOutLabel:"Jan 3",nights:2,estimatedTotal:null,status:"pending",note:""};
  const html=renderToStaticMarkup(React.createElement(Panel,{bookings:[row],loading:false,error:"",updatingId:"",onApprove:()=>{},onDecline:()=>{}}));
  assert.match(html,/Cabin.*4 guests/);assert.match(html,/Total to be confirmed by host/);assert.doesNotMatch(html,/\$0/);
  const variableHtml=renderToStaticMarkup(React.createElement(Panel,{bookings:[{
    ...row,estimatedTotal:263,estimateStatus:"variable_charges_excluded",refundableDepositCents:5000,
  }],loading:false,error:"",updatingId:"",onApprove:()=>{},onDecline:()=>{}}));
  assert.match(variableHtml,/Known charges only; variable electricity or other costs are not included/);
  assert.match(variableHtml,/Refundable deposit, separate from estimate: \$50\.00/);
  const Trips=load("src/app/account/components/AccountTripsPanel.tsx",{
    react:React,"react/jsx-runtime":jsx,"next/link":"a","../account.module.css":{},"@/lib/listing-types":types,
    "@/lib/format":{formatUsdFromCents:(cents)=>Number.isSafeInteger(cents)?`$${(cents/100).toFixed(2)}`:"N/A"},
    "./BookingAccessInstructions":()=>null,
  }).default;
  const trips=renderToStaticMarkup(React.createElement(Trips,{loading:false,error:"",trips:[{...row,listingId:"demo",
    destination:"Austin, TX",classification:"upcoming",reviewed:false}]}));
  assert.match(trips,/Cabin.*4 guests/);
  const metrics=load("src/app/components/hostDashboardUtils.ts");
  const approvedRow={...row,status:"approved"};
  assert.equal(metrics.getLifetimeRevenue([{...approvedRow,listingId:"demo",estimatedTotal:null}]),0);
  assert.equal(metrics.getLifetimeRevenue([
    {...approvedRow,listingId:"demo",estimatedTotal:0.1,estimatedTotalCents:10},
    {...approvedRow,id:"second",listingId:"demo",estimatedTotal:0.2,estimatedTotalCents:20},
  ]),0.3);
});

test("demo emulator: canonical listing and inquiry contracts preserve legacy compatibility",{
  skip:!process.env.FIRESTORE_EMULATOR_HOST,
},async t=>{
  const {initializeTestEnvironment,assertSucceeds,assertFails}=require("@firebase/rules-unit-testing");
  const fs=require("firebase/firestore");
  const env=await initializeTestEnvironment({projectId:"demo-rvnb-rules-test",firestore:{rules:readFileSync("firestore.rules","utf8")}});
  const host=env.authenticatedContext("host",{email_verified:true}).firestore(),
    other=env.authenticatedContext("other",{email_verified:true}).firestore(),
    guest=env.authenticatedContext("guest",{email_verified:true}).firestore(),
    anon=env.unauthenticatedContext().firestore();
  const ref=(db,id)=>fs.doc(db,"listings",id);
  const typedListing=(type,overrides={})=>{
    const data=listing(type,overrides);
    if(types.isAccommodation(type))return data;
    const space={...data};
    delete space.accommodation;
    delete space.stayAmenities;
    return {
      ...space,
      nearbyAttractions:"",
      maxLengthFt:35,
      hookups:"Full",
      rvCompatibility:{...plain(rvCompatibility.EMPTY_RV_COMPATIBILITY),accessInstructions:""},
      power:"None",water:"None",sewer:"None",laundry:"None",
      wifi:false,petsAllowed:false,firePit:false,picnicTable:false,pullThrough:false,
      trashPickup:false,securityCameras:false,gym:false,bathrooms:false,showers:false,
    };
  };
  const createTyped=(db,id,data)=>{
    const batch=fs.writeBatch(db);
    batch.set(ref(db,id),data);
    batch.set(fs.doc(db,"listingPrivate",id),{
      hostId:data.hostId,accessInstructions:"",updatedAt:fs.serverTimestamp(),
    });
    return batch.commit();
  };
  const seedTyped=async(id,data)=>env.withSecurityRulesDisabled(async context=>{
    const db=context.firestore();
    await fs.setDoc(ref(db,id),data);
    await fs.setDoc(fs.doc(db,"listingPrivate",id),{
      hostId:data.hostId,accessInstructions:"",updatedAt:fs.serverTimestamp(),
    });
  });
  const inquiry=(type,overrides={})=>({
    listingId:type,hostId:"host",guestId:"guest",listingType:type,
    bookingType:types.inquiryBookingType(type),guestCount:4,checkIn:"2099-01-01",checkOut:"2099-01-03",
    nights:2,estimatedTotal:180,estimateStatus:"nightly_estimate",note:"",status:"pending",createdAt:fs.serverTimestamp(),...overrides,
  });
  const send=(db,type,overrides={})=>fs.setDoc(fs.doc(fs.collection(db,"bookings")),inquiry(type,overrides));
  try {
    await env.clearFirestore();
    await t.test("direct listing writes are denied while public type queries remain available",async()=>{
      for(const type of Object.keys(types.LISTING_TYPES)) {
        const data=typedListing(type);
        await assertFails(createTyped(host,type,data));
        await seedTyped(type,data);
        await assertFails(fs.updateDoc(ref(host,type),{title:"Updated local fixture"}));
        await assertFails(fs.updateDoc(ref(other,type),{title:"stolen"}));
        await assertFails(fs.updateDoc(ref(anon,type),{title:"anonymous"}));
        await assertFails(fs.updateDoc(ref(host,type),{hostId:"other"}));
      }
      await assertFails(createTyped(anon,"anon",typedListing("cabin")));
      await assertFails(createTyped(other,"spoof",typedListing("cabin")));
      await env.withSecurityRulesDisabled(async context=>{
        assert.equal((await fs.getDoc(ref(context.firestore(),"anon"))).exists(),false);
        assert.equal((await fs.getDoc(fs.doc(context.firestore(),"listingPrivate","anon"))).exists(),false);
      });
      const found=await assertSucceeds(fs.getDocs(fs.query(
        fs.collection(anon,"listings"),
        fs.where("publicPrivacyVersion","==",1),
        fs.where("listingType","in",["host_rv","mobile_home","cabin"]),
      )));
      assert.equal(found.size,3);
    });
    await t.test("direct client creation is denied for valid and malformed listing payloads",async()=>{
      const bad=[{listingType:"yacht"},{accommodation:accommodation({maxGuests:0})},{accommodation:accommodation({maxGuests:31})},
        {accommodation:accommodation({maxGuests:"4"})},{accommodation:accommodation({beds:{queen:1}})},
        {accommodation:accommodation({bathrooms:.3})},{accommodation:accommodation({bedrooms:-1})},
        {accommodation:accommodation({checkInFrom:"25:00"})},{stayAmenities:{wifi:true}},{stayAmenities:{verified:true}},
        {price:-1},{price:Infinity},{price:"90"},{pricingType:"Yearly"}];
      for(const [i,patch] of bad.entries())await assertFails(createTyped(host,`bad-${i}`,typedListing("cabin",patch)));
      await assertFails(createTyped(host,"boundary",typedListing("cabin",{accommodation:accommodation({maxGuests:30,bathrooms:.5})})));
      await assertFails(createTyped(host,"bad-rv",typedListing("host_rv",{accommodation:accommodation({rvLengthFt:null})})));
    });
    await t.test("direct edits cannot switch types or overwrite compatible and legacy records",async()=>{
      await seedTyped("switch",typedListing("cabin"));
      await env.withSecurityRulesDisabled(async context=>{
        await fs.updateDoc(ref(context.firestore(),"switch"),{
        maxLengthFt:35,imageUrl:"https://example.test/photo.webp",
        oldCustom:"untouched",
        });
      });
      await assertFails(fs.updateDoc(ref(host,"switch"),{title:"changed"}));
      await assertFails(fs.updateDoc(ref(host,"switch"),{listingType:"rv_space"}));
      await assertFails(fs.updateDoc(ref(host,"switch"),{listingType:"host_rv"}));
      let saved=(await fs.getDoc(ref(host,"switch"))).data();
      assert.equal(saved.listingType,"cabin");assert.equal(saved.price,90);
      assert.equal(saved.imageUrl,"https://example.test/photo.webp");
      assert.equal(saved.oldCustom,"untouched");
      await assertFails(fs.updateDoc(ref(host,"switch"),{listingType:fs.deleteField()}));
      await env.withSecurityRulesDisabled(async context=>{
        await fs.setDoc(ref(context.firestore(),"legacy"),{
          hostId:"host",title:"Legacy space",power:"special unknown",oldCustom:"preserved",
        });
      });
      await assertFails(fs.updateDoc(ref(host,"legacy"),{title:"Legacy title updated"}));
      await env.withSecurityRulesDisabled(async context=>{
        assert.equal((await fs.getDoc(ref(context.firestore(),"legacy"))).data().oldCustom,"preserved");
      });
      await env.withSecurityRulesDisabled(async context=>{
        await fs.setDoc(ref(context.firestore(),"legacy"),{
          hostId:"host",title:"Sanitized legacy space",city:"Austin",state:"TX",
          description:"Sanitized public description.",price:90,pricingType:"Night",
          publicPrivacyVersion:1,
        });
      });
      await assertFails(fs.updateDoc(ref(host,"legacy"),{title:"Legacy title updated"}));
      await env.withSecurityRulesDisabled(async context=>{
        assert.equal((await fs.getDoc(ref(context.firestore(),"legacy"))).data().title,"Sanitized legacy space");
      });
    });
    await t.test("booking inquiries are callable-only for every listing period and type",async()=>{
      await assertFails(send(guest,"cabin"));
      await assertFails(send(anon,"cabin"));
      await assertFails(send(host,"cabin",{guestId:"host"}));
      await assertFails(send(guest,"rv_space"));
      for(const period of ["Weekly","Monthly"]) {
        await env.withSecurityRulesDisabled(async context=>{
          await fs.updateDoc(ref(context.firestore(),"cabin"),{pricingType:period});
        });
        await assertFails(fs.updateDoc(ref(host,"cabin"),{pricingType:period}));
        await assertFails(send(guest,"cabin",{estimatedTotal:null,estimateStatus:"host_confirmation_required"}));
        await assertFails(send(guest,"cabin",{estimatedTotal:180,estimateStatus:"fixed_estimate"}));
      }
    });
  } finally {await env.cleanup();}
});
