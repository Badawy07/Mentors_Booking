export type User = {id:string;name:string;email:string;role:'CUSTOMER'|'OWNER'|'ADMIN';verified:boolean;hostingEnabled?:boolean;accountRole?:'CUSTOMER'|'OWNER'|'ADMIN'};
export type Destination = {id:string;name:string;nameAr:string;image:string;enabled:boolean;description:string;descriptionAr:string;compounds:Compound[]};
export type HomeSection='promotions'|'destinations'|'stays'|'experiences';
export type HomePromotion={kind:string;title:string;titleAr:string;body:string;bodyAr:string};
export type HomeSections={backgroundImage?:string;featuredProperties:string[];featuredDestinations:string[];order:HomeSection[];promotions:HomePromotion[]};
export type HomepageContent = {headline:string;headlineAr:string;description:string;descriptionAr:string;image:string;sections?:HomeSections|null;featuredStays?:Property[]};
export type Compound = {id:string;name:string;nameAr:string;destinationId:string;destination:Destination};
export type Property = {id:string;name:string;nameAr:string;description:string;descriptionAr:string;image:string;gallery?:string[];video?:string|null;sizeSqm?:number|null;condition?:string;type:string;compound:Compound;capacity:number;bedrooms:number;bathrooms:number;nightly:number;minNights:number;maxNights:number;status:string;cancellationPolicy:string;verified:boolean;demo:boolean;amenities:string[];reviews:{id:string;name:string;stars:number;comment:string}[];blackouts?:{id:string;checkIn:string;checkOut:string}[]};
export type Experience = {id:string;name:string;nameAr:string;image:string;destinationId:string;kind:string;price:number};
export type ItineraryItem={day:string;name:string;nameAr?:string;price?:number};
export type Booking = {id:string;status:string;property:Property;checkIn:string;checkOut:string;nightly:number;total:number;deposit:number;commission:number;guests:number;deadline:string;review?:{id:string}|null;cancellationPolicy:string;payments?:{state?:string;provider?:string;amount?:number;refund?:{amount:number;state:string}}[];itinerary?:ItineraryItem[]};
export type Notice = {id:string;message:string;messageAr:string;readAt:string|null;createdAt:string;category:string;bookingId:string|null;propertyId:string|null};
export type AvailabilityRange={checkIn:string;checkOut:string;kind:'BLOCKED'|'RESERVED'};
let portal:User['role']='CUSTOMER';
export function setApiPortal(role:User['role']) {
  portal=role;
}
export function apiPath(path:string) {
  return '/api'+path+(path.includes('?')?'&':'?')+'portal='+portal;
}
export function money(minor:number,ar=false) {
  return new Intl.NumberFormat(ar?'ar-EG':'en-EG',{style:'currency',currency:'EGP',maximumFractionDigits:minor%100===0?0:2}).format(minor/100);
}
export async function api<T>(path:string, method='GET', data?:unknown, signal?:AbortSignal):Promise<T> {
  const response = await fetch(apiPath(path),{method,signal,cache:'no-store',headers:data===undefined?undefined:{'Content-Type':'application/json'},body:data===undefined?undefined:JSON.stringify(data)});
  const result = await response.json();
  if(!response.ok) throw new Error(result.error??'Request failed');
  return result;
}
export async function switchPortal(target:'OWNER'|'CUSTOMER',origin:string) {
  const destination=new URL('/',origin);
  if(!['http:','https:'].includes(destination.protocol))throw Error('Invalid portal address');
  const {token}=await api<{token:string}>('/auth/switch','POST',{target});
  destination.hash=new URLSearchParams({portalSwitch:token}).toString();
  window.location.assign(destination);
}
export async function readPortalSession(signal?:AbortSignal) {
  const params=new URLSearchParams(window.location.hash.slice(1));
  const token=params.get('portalSwitch');
  if(!token)return api<User|null>('/auth/me','GET',undefined,signal);
  window.history.replaceState(window.history.state,'',window.location.pathname+window.location.search);
  return api<User>('/auth/switch/redeem','POST',{token},signal);
}
export const types=['Chalet','Villa','Apartment','Duplex','Penthouse','Studio','Beach house'];
export const date = (value:string) => value.slice(0,10);
export const label = (value:string) => value.toLowerCase().replaceAll('_',' ').replace(/^./,c=>c.toUpperCase());
