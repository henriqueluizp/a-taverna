import { Link } from 'react-router';
import { AVATARS } from '@taverna/game-content';
import { TopNavBar } from '../../components/TopNavBar.js';
import { AvatarBadge } from '../../components/AvatarAndCard.js';
import { ArrowLeftIcon, SettingsIcon, VolumeIcon } from '../../components/Icons.js';
import { useSettingsStore } from '../../stores/useSettingsStore.js';
import { useToastStore } from '../../stores/useToastStore.js';
import { TavernButton } from '../../components/TavernButton.js';

export function SettingsPage() {
  const {
    nickname,
    avatar,
    musicVolume,
    sfxVolume,
    ambientVolume,
    reducedMotion,
    setNickname,
    setAvatar,
    setMusicVolume,
    setSfxVolume,
    setAmbientVolume,
    setReducedMotion,
  } = useSettingsStore();

  const pushToast = useToastStore((s) => s.pushToast);

  return (
    <div className="tavern-wood-bg min-h-screen">
      <TopNavBar />
      <main className="mx-auto max-w-3xl px-4 py-8">
        <div className="mb-6 flex items-center justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 font-display text-3xl font-bold text-[#E8B85C]">
              <SettingsIcon size={26} /> Configurações
            </h1>
            <p className="mt-1 font-ui text-sm text-[#EAD7AD]/80">
              Preferências locais salvas automaticamente neste navegador.
            </p>
          </div>
          <Link
            to="/"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-[#805031]/60 bg-[#2C1D15] px-4 py-2 font-ui text-sm text-[#EAD7AD] hover:border-[#E8B85C]"
          >
            <ArrowLeftIcon size={16} />
            Voltar
          </Link>
        </div>

        <div className="space-y-6 font-ui">
          {/* Perfil */}
          <section className="tavern-panel rounded-2xl p-5 sm:p-6">
            <h2 className="font-display text-xl font-bold text-[#E8B85C]">Perfil do jogador</h2>
            <div className="mt-4 space-y-4">
              <div>
                <label htmlFor="settings-nick" className="block text-xs text-[#EAD7AD]/75">
                  Apelido padrão
                </label>
                <input
                  id="settings-nick"
                  type="text"
                  maxLength={20}
                  value={nickname}
                  onChange={(e) => setNickname(e.target.value)}
                  className="tavern-input mt-1 w-full rounded-lg px-3.5 py-2.5 text-sm"
                />
              </div>

              <div>
                <span className="block text-xs text-[#EAD7AD]/75">Avatar padrão</span>
                <div className="mt-2 grid grid-cols-5 gap-2.5 sm:grid-cols-10">
                  {AVATARS.map((av) => (
                    <button
                      key={av}
                      type="button"
                      onClick={() => setAvatar(av)}
                      aria-label={`Selecionar avatar ${av}`}
                      className={`flex items-center justify-center rounded-xl p-1 ${
                        avatar === av
                          ? 'bg-[#E8B85C]/20 ring-2 ring-[#E8B85C]'
                          : 'bg-[#17110F]/55 hover:bg-[#38251B]/70'
                      }`}
                    >
                      <AvatarBadge avatar={av} size="sm" />
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* Áudio */}
          <section className="tavern-panel rounded-2xl p-5 sm:p-6">
            <h2 className="flex items-center gap-2 font-display text-xl font-bold text-[#E8B85C]">
              <VolumeIcon size={20} /> Controles de áudio
            </h2>
            <p className="mt-1 text-xs text-[#EAD7AD]/70">
              Volumes independentes usados pelo motor sonoro da taverna.
            </p>
            <div className="mt-4 space-y-4">
              {[
                {
                  id: 'vol-music',
                  label: 'Música da taverna',
                  value: musicVolume,
                  onChange: setMusicVolume,
                },
                {
                  id: 'vol-sfx',
                  label: 'Efeitos sonoros (cartas, moedas, desafios)',
                  value: sfxVolume,
                  onChange: setSfxVolume,
                },
                {
                  id: 'vol-ambient',
                  label: 'Ambiente (lareira e salão)',
                  value: ambientVolume,
                  onChange: setAmbientVolume,
                },
              ].map((ctrl) => (
                <div key={ctrl.id}>
                  <div className="flex items-center justify-between text-sm">
                    <label htmlFor={ctrl.id} className="text-[#EAD7AD]">
                      {ctrl.label}
                    </label>
                    <span className="font-mono text-xs text-[#E8B85C] tabular-nums">
                      {Math.round(ctrl.value * 100)}%
                    </span>
                  </div>
                  <input
                    id={ctrl.id}
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(ctrl.value * 100)}
                    onChange={(e) => ctrl.onChange(Number(e.target.value) / 100)}
                    className="mt-1.5 w-full accent-[#E8B85C]"
                  />
                </div>
              ))}
            </div>
          </section>

          {/* Acessibilidade */}
          <section className="tavern-panel rounded-2xl p-5 sm:p-6">
            <h2 className="font-display text-xl font-bold text-[#E8B85C]">Acessibilidade</h2>
            <div className="mt-4 flex items-center justify-between gap-4 rounded-xl border border-[#805031]/45 bg-[#17110F]/60 px-4 py-3.5">
              <div>
                <div className="text-sm font-medium text-[#EAD7AD]">
                  Reduzir movimentos e animações
                </div>
                <p className="mt-0.5 text-xs text-[#EAD7AD]/70">
                  Desativa partículas de brasa, cintilação de velas e transições não essenciais.
                </p>
              </div>
              <input
                type="checkbox"
                checked={reducedMotion}
                onChange={(e) => setReducedMotion(e.target.checked)}
                aria-label="Reduzir movimentos e animações"
                className="h-5 w-5 accent-[#E8B85C]"
              />
            </div>

            <div className="mt-4 flex justify-end">
              <TavernButton
                variant="primary"
                onClick={() => pushToast('success', 'Preferências salvas com sucesso!')}
              >
                Confirmar preferências
              </TavernButton>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
