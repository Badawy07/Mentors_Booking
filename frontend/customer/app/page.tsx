import Marketplace from './marketplace';
import type { Destination, Property, Experience, HomepageContent } from '@mentors/shared/client';
export const dynamic='force-dynamic';
async function get<T>(path:string,fallback:T) {
  try{
    const res=await fetch((process.env.API_ORIGIN??'http://127.0.0.1:4000')+'/api/'+path,{cache:'no-store'});
    return res.ok?await res.json() as T:fallback;
  }catch{return fallback;}
}
export default async function Home() {
  const [destinations,listings,experiences,homepage] = await Promise.all([
    get<Destination[]>('destinations',[]),
    get<{properties:Property[]}>('properties',{properties:[]}),
    get<Experience[]>('experiences',[]),
    get<HomepageContent|null>('homepage',null)
  ]);
  return <Marketplace initial={{ownerUrl:process.env.OWNER_PUBLIC_URL??'http://localhost:5173',demo:process.env.DEMO_MODE==='true',destinations,properties:listings.properties,experiences,homepage}}/>;
}
