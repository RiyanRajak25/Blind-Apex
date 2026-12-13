import { DEFAULT_TUNING, type PhysicsTuning } from '../physics/vehiclePhysics';

export function mountDevTuningPanel(
  tuning: PhysicsTuning,
  onChange: () => void,
): { toggle: () => void; dispose: () => void } | null {
  if (!import.meta.env.DEV) return null;

  const box = document.createElement('aside');
  box.id = 'devTuning';
  box.hidden = true;
  box.innerHTML = `
    <div style="font:700 13px sans-serif;letter-spacing:1px;color:#ff7b24;margin-bottom:8px;">DEV PHYSICS TUNING (F8)</div>
    <label>Tire Grip <span data-v="gripMul">1.00</span><input data-k="gripMul" type="range" min="0.5" max="1.6" step="0.02" value="1"></label>
    <label>Engine Power <span data-v="powerMul">1.00</span><input data-k="powerMul" type="range" min="0.5" max="1.8" step="0.02" value="1"></label>
    <label>Brakes <span data-v="brakeMul">1.00</span><input data-k="brakeMul" type="range" min="0.5" max="1.6" step="0.02" value="1"></label>
    <label>Drift Rear Grip <span data-v="driftGripMul">1.00</span><input data-k="driftGripMul" type="range" min="0.4" max="1.5" step="0.02" value="1"></label>
    <label>Aero Downforce <span data-v="downforceMul">1.00</span><input data-k="downforceMul" type="range" min="0" max="2.2" step="0.05" value="1"></label>
    <button id="devResetBtn" type="button" style="margin-top:6px;width:100%;padding:4px 8px;background:#262b30;color:#fff;border:1px solid #454d54;cursor:pointer;">Reset Defaults</button>
  `;
  Object.assign(box.style, {
    position: 'fixed',
    top: '68px',
    right: '14px',
    width: '230px',
    padding: '12px',
    background: 'rgba(12,16,15,0.92)',
    border: '1px solid #ff6b1a',
    color: '#e5e9ee',
    font: '12px sans-serif',
    zIndex: '999',
    borderRadius: '4px',
  });
  document.body.appendChild(box);

  box.querySelectorAll<HTMLInputElement>('input[type="range"]').forEach((inp) => {
    const key = inp.dataset.k as keyof PhysicsTuning;
    inp.addEventListener('input', () => {
      const val = Number(inp.value);
      tuning[key] = val;
      const lbl = box.querySelector(`[data-v="${key}"]`);
      if (lbl) lbl.textContent = val.toFixed(2);
      onChange();
    });
  });

  box.querySelector('#devResetBtn')?.addEventListener('click', () => {
    Object.assign(tuning, DEFAULT_TUNING);
    box.querySelectorAll<HTMLInputElement>('input[type="range"]').forEach((inp) => {
      const k = inp.dataset.k as keyof PhysicsTuning;
      inp.value = String(DEFAULT_TUNING[k]);
      const lbl = box.querySelector(`[data-v="${k}"]`);
      if (lbl) lbl.textContent = DEFAULT_TUNING[k].toFixed(2);
    });
    onChange();
  });

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'F8') {
      e.preventDefault();
      box.hidden = !box.hidden;
    }
  };
  window.addEventListener('keydown', onKey);

  return {
    toggle: () => { box.hidden = !box.hidden; },
    dispose: () => {
      window.removeEventListener('keydown', onKey);
      box.remove();
    },
  };
}
