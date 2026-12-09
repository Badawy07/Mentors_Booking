import { PrismaClient } from '@prisma/client';
import { PrismaPg } from "@prisma/adapter-pg";
import { z } from 'zod';

export const db = new PrismaClient({adapter:new PrismaPg({connectionString:process.env.DATABASE_URL})});
export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export function assert(ok: unknown, status: number, message: string): asserts ok {
  if (!ok) throw new HttpError(status, message);
}
export const demo = () => process.env.DEMO_MODE === 'true' && process.env.NODE_ENV !== 'production';
export const publicUser = { id: true, name: true, email: true, role: true, verified: true } as const;
export const activeAccount = { suspendedAt:null,deletedAt:null } as const;
export const publicListing = { status:'PUBLISHED',owner:activeAccount,compound:{destination:{enabled:true}} } as const;
export const propertyInclude = { compound: { include: { destination: true } }, reviews: { where:{removedAt:null},take:12 } } as const;
export const dayMs = 86_400_000;
export const dateRange = z.object({checkIn: z.iso.date(), checkOut: z.iso.date()})
  .refine(d => d.checkOut > d.checkIn, 'Check-out must follow check-in')
  .refine(d => (Date.parse(d.checkOut) - Date.parse(d.checkIn)) / dayMs <= 30, 'A stay may span at most 30 nights');
export const today = () => new Intl.DateTimeFormat('en-CA', {timeZone:'Africa/Cairo', year:'numeric', month:'2-digit', day:'2-digit'}).format(new Date());
export function cairoMidnight(day: string) {
  const utc = Date.parse(day);
  const format = new Intl.DateTimeFormat('en', {timeZone:'Africa/Cairo', timeZoneName:'longOffset'});
  const offset = format.formatToParts(new Date(utc - 4 * 3600000)).find(part => part.type === 'timeZoneName')!.value;
  const match = /^GMT([+-])(\d{2}):(\d{2})$/.exec(offset);
  return match ? utc - (match[1] === '+' ? 1 : -1) * (+match[2] * 60 + +match[3]) * 60000 : utc;
}
export function quote(nightly: number, nights: number) {
  const total = nightly * nights;
  return {nightly, total, deposit: Math.floor((total * 20 + 50) / 100), commission: Math.floor((total * 5 + 50) / 100)};
}

export async function settings() {
  return db.platformSettings.findUniqueOrThrow({where:{id:'marketplace'}});
}

export function checkPublicText(...values: string[]) {
  for (const value of values) {
    assert(!/(https?:\/\/|www\.|[\w.-]+@[\w.-]+|(?:[\d٠-٩۰-۹][ .()+-]*){9,})/iu.test(value),400,'Remove external links and private contact information');
  }
}
