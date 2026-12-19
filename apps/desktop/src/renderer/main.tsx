import { createRoot } from 'react-dom/client';
import './style.css';

const root = document.getElementById('root');
if (!root) throw new Error('Missing application root');

createRoot(root).render(
  <main>
    <div className="mark" aria-hidden="true" />
    <h1>ALTER</h1>
    <p lang="en">Another you. Growing with you.</p>
    <small>v{window.alter.version}</small>
  </main>,
);
