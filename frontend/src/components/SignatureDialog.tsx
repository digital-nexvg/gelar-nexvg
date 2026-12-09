import { useEffect, useRef, useState, type PointerEvent } from "react";
import { Button } from "./Button";
import type { Signature } from "../services/teamApi";

export function SignatureDrawing({ signature, className }: { signature: Signature; className?: string }) {
  return (
    <svg aria-label="Assinatura do cliente" className={className} viewBox="0 0 600 240" role="img">
      {signature.map((stroke, index) => (
        <polyline
          key={index}
          points={stroke.map((point) => `${point.x * 600},${point.y * 240}`).join(" ")}
          fill="none" stroke="#142c38" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"
        />
      ))}
    </svg>
  );
}

export function SignatureDialog({ initial, onSave, onCancel }: {
  initial: Signature; onSave: (signature: Signature) => void; onCancel: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const pointer = useRef<number | null>(null);
  const strokesRef = useRef<Signature>(initial.map((stroke) => [...stroke]));
  const [strokes, setStrokes] = useState(strokesRef.current);
  const [error, setError] = useState("");

  useEffect(() => {
    dialogRef.current?.showModal();
  }, []);

  function point(event: PointerEvent<SVGSVGElement>) {
    const matrix = event.currentTarget.getScreenCTM();
    if (!matrix) {
      setError("Não foi possível registrar a assinatura. Tente novamente.");
      return null;
    }
    const position = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    return {
      x: Math.round(Math.min(1, Math.max(0, position.x / 600)) * 10000) / 10000,
      y: Math.round(Math.min(1, Math.max(0, position.y / 240)) * 10000) / 10000,
    };
  }

  function start(event: PointerEvent<SVGSVGElement>) {
    if (pointer.current !== null || strokesRef.current.length >= 128 ||
      strokesRef.current.reduce((total, stroke) => total + stroke.length, 0) >= 5000) return;
    event.preventDefault();
    const first = point(event);
    if (!first) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    pointer.current = event.pointerId;
    strokesRef.current = [...strokesRef.current, [first]];
    setStrokes(strokesRef.current);
    setError("");
  }

  function move(event: PointerEvent<SVGSVGElement>) {
    if (pointer.current !== event.pointerId) return;
    event.preventDefault();
    const current = strokesRef.current;
    const last = current[current.length - 1];
    if (!last || last.length >= 500 || current.reduce((total, stroke) => total + stroke.length, 0) >= 5000) return;
    const next = point(event);
    if (!next) return;
    if (next.x === last[last.length - 1]?.x && next.y === last[last.length - 1]?.y) return;
    strokesRef.current = [...current.slice(0, -1), [...last, next]];
    setStrokes(strokesRef.current);
  }

  function finish(event: PointerEvent<SVGSVGElement>) {
    if (pointer.current !== event.pointerId) return;
    move(event);
    pointer.current = null;
    const current = strokesRef.current;
    const last = current[current.length - 1];
    if (last && last.length < 2) {
      strokesRef.current = current.slice(0, -1);
      setStrokes(strokesRef.current);
    }
  }

  function confirm() {
    const valid = strokesRef.current.some((stroke) => stroke.some((point, index) =>
      index > 0 && Math.hypot(point.x - stroke[index - 1]!.x, point.y - stroke[index - 1]!.y) >= 0.001,
    ));
    if (!valid) {
      setError("Peça ao cliente para assinar antes de confirmar.");
      return;
    }
    onSave(strokesRef.current);
  }

  return (
    <dialog aria-labelledby="signature-title" className="team-signature-dialog" ref={dialogRef}
      onCancel={(event) => { event.preventDefault(); onCancel(); }}>
      <h2 id="signature-title">Assinatura do cliente</h2>
      <p>Peça ao cliente para assinar no quadro com o dedo ou com uma caneta.</p>
      <svg aria-label="Área para assinatura" className="team-signature-pad" role="img" viewBox="0 0 600 240" preserveAspectRatio="none"
        onPointerDown={start} onPointerMove={move} onPointerUp={finish} onPointerCancel={finish}>
        {strokes.map((stroke, index) => (
          <polyline key={index} points={stroke.map((item) => `${item.x * 600},${item.y * 240}`).join(" ")}
            fill="none" stroke="#142c38" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        ))}
      </svg>
      {error ? <p className="module-request-error" role="alert">{error}</p> : null}
      <div className="team-signature-actions">
        <Button type="button" variant="secondary" onClick={() => { strokesRef.current = []; setStrokes([]); setError(""); }}>Limpar</Button>
        <Button type="button" variant="secondary" onClick={onCancel}>Cancelar</Button>
        <Button type="button" onClick={confirm}>Confirmar assinatura</Button>
      </div>
    </dialog>
  );
}
