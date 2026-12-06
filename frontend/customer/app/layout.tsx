import type { Metadata } from 'next';
import './style.css';
import '@fontsource/plus-jakarta-sans/latin-400.css';
import '@fontsource/plus-jakarta-sans/latin-600.css';
import '@fontsource/plus-jakarta-sans/latin-800.css';
import '@fontsource/cairo/arabic-400.css';
import '@fontsource/cairo/arabic-700.css';
export const metadata: Metadata = {
  title: 'Mentors Booking | Egypt’s coastal stays',
  description: 'Explore coastal stays and local experiences on Egypt’s North Coast and in Ain Sokhna.',
};
export default function Layout({children}:{children:React.ReactNode}) {
  return <html lang="en"><body>{children}</body></html>;
}
