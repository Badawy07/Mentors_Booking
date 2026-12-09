import { createRoot } from 'react-dom/client';
import Dashboard from '@mentors/shared/dashboard';
import { setApiPortal } from '@mentors/shared/client';
setApiPortal('ADMIN');
createRoot(document.getElementById('root')!).render(<Dashboard role="ADMIN"/>);
