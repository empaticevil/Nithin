import { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Layers, RotateCcw } from 'lucide-react';
import { GATE_LABEL } from '../../shared/engine';
import type { DecisionKey, DecisionKeyInfo, GateState } from '../../shared/types';
import { mountBriefStage, type BriefStageHandle, type CameraPreset } from '../three/briefStage';

interface BriefReady3DStageProps {
  gateState: GateState | 'idle';
  keys: DecisionKeyInfo[];
  selectedKey: DecisionKey | null;
  onSelectKey: (key: DecisionKey) => void;
}

const DEFAULT_PILLARS: Array<{ key: DecisionKey; label: string }> = [
  { key: 'deliverable', label: 'Deliverable' },
  { key: 'size', label: 'Size / scope' },
  { key: 'deadline', label: 'Deadline' },
  { key: 'content', label: 'Content & materials' },
  { key: 'done', label: 'Definition of done' },
];

export function BriefReady3DStage({
  gateState,
  keys,
  selectedKey,
  onSelectKey,
}: BriefReady3DStageProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<BriefStageHandle | null>(null);
  const onSelectRef = useRef(onSelectKey);
  onSelectRef.current = onSelectKey;

  const [preset, setPreset] = useState<CameraPreset>('iso');
  const [explode, setExplode] = useState(0);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [hoveredKey, setHoveredKey] = useState<DecisionKey | null>(null);
  const [webglLost, setWebglLost] = useState(false);

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    try {
      const handle = mountBriefStage(
        el,
        { gateState, keys, selectedKey, explode, preset },
        {
          onSelectKey: (key) => onSelectRef.current(key),
          onHoverKey: (key) => setHoveredKey(key),
          onContextLost: () => setWebglLost(true),
        },
      );
      stageRef.current = handle;
      return () => {
        handle.dispose();
        stageRef.current = null;
      };
    } catch {
      setWebglLost(true);
      return undefined;
    }
    // Mount WebGLRenderer once; updates stream through stageRef.current.updateState
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    stageRef.current?.updateState({
      gateState,
      keys,
      selectedKey,
      explode,
      preset,
    });
  }, [gateState, keys, selectedKey, explode, preset]);

  const activeInspectKey = hoveredKey || selectedKey;
  const activeKeyInfo = activeInspectKey ? keys.find((k) => k.key === activeInspectKey) : undefined;
  const gateTitle = gateState === 'idle' ? 'Awaiting request' : GATE_LABEL[gateState];

  return (
    <div className="br-stage-shell" data-testid="brief-3d-stage" data-gate-state={gateState}>
      <div className="br-stage-top">
        <div className="br-stage-title">
          <span className="br-stage-kicker">Spatial Brief Model</span>
          <span className="br-stage-sep" aria-hidden="true">·</span>
          <span className={`br-stage-status state-${gateState}`}>{gateTitle}</span>
        </div>
        {activeKeyInfo && (
          <div className="br-stage-inspect">
            <span>{activeKeyInfo.label}</span>
            <span aria-hidden="true">·</span>
            <span>{activeKeyInfo.status}</span>
          </div>
        )}
      </div>

      {webglLost ? (
        <div className="br-stage-fallback" role="region" aria-label="Brief structure overview">
          <div className="br-fallback-grid">
            {DEFAULT_PILLARS.map((p) => {
              const info = keys.find((k) => k.key === p.key);
              const status = info?.status || 'idle';
              return (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => onSelectKey(p.key)}
                  className={`br-fallback-node status-${status}`}
                >
                  <span>{p.label}</span>
                  <span>{info ? info.status : 'ready'}</span>
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <div
          ref={mountRef}
          className="br-stage-canvas"
          aria-label="Interactive 3D visualization of the 5 BriefReady start-work gate pillars. Drag to orbit, click a pillar to inspect."
        />
      )}

      {/* Unified Collapsible Bottom Control Dock (solid/rgba surfaces, zero backdrop-blur over WebGL) */}
      <div className={`br-dock-wrap${dockCollapsed ? ' collapsed' : ''}`}>
        <button
          type="button"
          className="br-dock-toggle"
          aria-expanded={!dockCollapsed}
          onClick={() => setDockCollapsed((prev) => !prev)}
        >
          {dockCollapsed ? (
            <>
              <ChevronUp size={14} aria-hidden="true" /> Show 3D Controls
            </>
          ) : (
            <>
              <ChevronDown size={14} aria-hidden="true" /> Hide Controls
            </>
          )}
        </button>

        {!dockCollapsed && (
          <div className="br-dock-bar" role="toolbar" aria-label="3D viewport controls">
            <div className="br-dock-group" role="group" aria-label="Camera views">
              <button
                type="button"
                className={preset === 'iso' ? 'active' : ''}
                onClick={() => setPreset('iso')}
              >
                Isometric
              </button>
              <button
                type="button"
                className={preset === 'top' ? 'active' : ''}
                onClick={() => setPreset('top')}
              >
                Top Gate
              </button>
              <button
                type="button"
                className={preset === 'core' ? 'active' : ''}
                onClick={() => setPreset('core')}
              >
                Core Focus
              </button>
            </div>

            <label className="br-dock-slider">
              <Layers size={14} aria-hidden="true" />
              <span>Explode</span>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(explode * 100)}
                aria-label="Explode 3D brief model"
                onChange={(e) => setExplode(Number(e.target.value) / 100)}
              />
            </label>

            <button
              type="button"
              className="br-dock-reset"
              aria-label="Reset 3D view"
              onClick={() => {
                setPreset('iso');
                setExplode(0);
              }}
            >
              <RotateCcw size={14} aria-hidden="true" />
              <span>Reset</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
