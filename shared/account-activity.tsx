import { useQuery } from '@tanstack/react-query';
import { api,date,label,money } from './client';

type ActivityBooking={id:string;status:string;checkIn:string;checkOut:string;total:number;property:{name:string;nameAr:string};
  review:{stars:number;comment:string}|null;
  payments:{provider:string;state:string;amount:number;refund:{state:string;amount:number}|null;payout:{amount:number}|null}[]};
type Activity={properties:{id:string;name:string;nameAr:string;status:string}[];travel:ActivityBooking[];hosting:ActivityBooking[];
  identityReview:{status:string}|null;hostApplication:{status:string}|null};

export default function AccountActivity({id,ar}:{id:string;ar:boolean}){
  const t=(en:string,arabic:string)=>ar?arabic:en;
  const {data,error,isPending}=useQuery({
    queryKey:['account-activity',id],queryFn:({signal})=>api<Activity>('/admin/users/'+id+'/activity','GET',undefined,signal)
  });
  if(isPending)return <p role="status">{t('Loading account history…','جارٍ تحميل سجل الحساب…')}</p>;
  if(error)return <p role="alert">{error.message}</p>;
  if(!data)return null;
  return <div className="account-activity">
    <p>{t('Identity review','مراجعة الهوية')} · {data.identityReview?label(data.identityReview.status):t('No submission','لا يوجد طلب')}</p>
    {data.hostApplication&&<p>{t('Host application','طلب الاستضافة')} · {label(data.hostApplication.status)}</p>}
    {data.properties.length>0&&<><h3>{t('Recent properties','العقارات الأخيرة')}</h3><ul>{data.properties.map(property=><li key={property.id}>{t(property.name,property.nameAr)} · {label(property.status)}</li>)}</ul></>}
    {([[data.travel,t('Recent customer bookings','حجوزات العميل الأخيرة')],[data.hosting,t('Recent hosted bookings','الحجوزات المستضافة الأخيرة')]] as const).map(([bookings,title])=><section key={title}>
      <h3>{title}</h3>
      {bookings.length===0&&<p>{t('No bookings to show.','لا توجد حجوزات لعرضها.')}</p>}
      {bookings.map(booking=><article className="dash-row" key={booking.id}><div>
        <b>{t(booking.property.name,booking.property.nameAr)}</b><p>{date(booking.checkIn)} – {date(booking.checkOut)} · {label(booking.status)} · {money(booking.total,ar)}</p>
        {booking.payments.map((payment,index)=><div key={index}>
          <p>{payment.provider} · {label(payment.state)} · {money(payment.amount,ar)}</p>
          {payment.refund&&<p>{t('Refund','رد المبلغ')} · {label(payment.refund.state)} · {money(payment.refund.amount,ar)}</p>}
          {payment.payout&&<p>{t('Recorded payout','الدفعة المسجلة')} · {money(payment.payout.amount,ar)}</p>}
        </div>)}
        {booking.review&&<p>{booking.review.stars}/5 · {booking.review.comment}</p>}
      </div></article>)}
    </section>)}
  </div>;
}
