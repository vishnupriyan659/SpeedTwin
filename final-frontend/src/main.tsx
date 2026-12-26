import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import {registerSpeedTwinServiceWorker} from './offline/swRegistration.ts';

void registerSpeedTwinServiceWorker();

createRoot(document.getElementById('root')!).render(<App />);
