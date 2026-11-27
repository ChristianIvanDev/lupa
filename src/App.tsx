import { useState } from 'react';
import { Analizador } from './components/Analizador';
import { EJEMPLOS } from './ejemplos';

export function App() {
  const [codigo, setCodigo] = useState(EJEMPLOS[0].codigo);

  return (
    <div className="shell">
      <header className="topbar">
        <a className="brand" href="./">
          <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" width="24" height="24" />
          <span>Lupa</span>
        </a>
        <span className="muted small tagline">Analizador de código Luau para Roblox</span>
      </header>
      <main className="principal">
        <Analizador codigo={codigo} onCodigo={setCodigo} />
      </main>
    </div>
  );
}
