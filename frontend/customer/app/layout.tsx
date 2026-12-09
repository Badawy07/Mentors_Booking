import type { Metadata } from 'next';
import '@mentors/shared/theme.css';
import './style.css';
import '@mentors/shared/notifications.css';
export const metadata: Metadata = {
  title: 'Mentors Booking | Egypt’s coastal stays',
  description: 'Explore coastal stays and local experiences on Egypt’s North Coast and in Ain Sokhna.',
};
export default function Layout({children}:{children:React.ReactNode}) {
  return <html lang="en"><body>{children}</body></html>;
}
