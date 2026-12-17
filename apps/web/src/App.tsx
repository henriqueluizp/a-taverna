import { CHARACTERS } from '@taverna/game-content';
import { PALETTE } from '@taverna/config';

export function App() {
  const characterList = Object.values(CHARACTERS);
  return (
    <main
      className="min-h-screen flex flex-col items-center justify-center p-6"
      style={{ backgroundColor: PALETTE.bgDark, color: PALETTE.parchment }}
    >
      <h1 className="text-4xl font-bold tracking-wide mb-2" style={{ color: PALETTE.gold }}>
        A Taverna
      </h1>
      <p className="text-sm opacity-80 mb-6">
        Fundação inicial pronta — {characterList.length} personagens registrados.
      </p>
    </main>
  );
}
