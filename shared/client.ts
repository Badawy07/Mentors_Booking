export type User = {id:string;name:string;email:string;role:'CUSTOMER'|'OWNER'|'ADMIN';verified:boolean};
export type Destination = {id:string;name:string;nameAr:string;image:string;compounds:Compound[]};
export type Compound = {id:string;name:string;nameAr:string;destinationId:string;destination:Destination};
export type Property = {id:string;name:string;nameAr:string;description:string;descriptionAr:string;image:string;gallery?:string[];type:string;compound:Compound;capacity:number;bedrooms:number;bathrooms:number;nightly:number;status:string;cancellationPolicy:string;verified:boolean;demo:boolean;amenities:string[];reviews:{id:string;name:string;stars:number;comment:string}[];blackouts?:{id:string;checkIn:string;checkOut:string}[]};
export type Experience = {id:string;name:string;nameAr:string;image:string;destinationId:string;kind:string;price:number};
export type ItineraryItem={day:string;name:string;nameAr?:string;price?:number};
export type Booking = {id:string;status:string;property:Property;checkIn:string;checkOut:string;total:number;deposit:number;commission:number;guests:number;deadline:string;review?:{id:string}|null;cancellationPolicy:string;payments?:{refund?:{amount:number;state:string}}[];itinerary?:ItineraryItem[]};
export type Notice = {id:string;message:string;messageAr:string;readAt:string|null};
export function money(minor:number,ar=false) {
  return new Intl.NumberFormat(ar?'ar-EG':'en-EG',{style:'currency',currency:'EGP',maximumFractionDigits:minor%100===0?0:2}).format(minor/100);
}
export async function api<T>(path:string, method='GET', data?:unknown):Promise<T> {
  const response = await fetch('/api'+path,{method,cache:'no-store',headers:data===undefined?undefined:{'Content-Type':'application/json'},body:data===undefined?undefined:JSON.stringify(data)});
  const result = await response.json();
  if(!response.ok) throw new Error(result.error??'Request failed');
  return result;
}
export const types=['Chalet','Villa','Apartment','Duplex','Penthouse','Studio','Beach house'];
export const date = (value:string) => value.slice(0,10);
export const label = (value:string) => value.toLowerCase().replaceAll('_',' ').replace(/^./,c=>c.toUpperCase());
