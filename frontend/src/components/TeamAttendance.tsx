import { useEffect, useState, type ChangeEvent } from "react";
import { Button } from "./Button";
import { SignatureDialog, SignatureDrawing } from "./SignatureDialog";
import { teamApi, type AttendanceClosure, type AttendancePhoto, type Signature, type TeamAttendance as Attendance, type TeamAttendanceInput } from "../services/teamApi";

type Props = {
  orderId: string;
  manager?: boolean;
  editable?: boolean;
  canClose?: boolean;
  onSaved?: (closed: boolean, attendance: Attendance) => void;
  startLabel?: string;
  responsibleNames?: string[];
  onBack?: () => void;
  onCancelAttendance?: () => Promise<void>;
  onDirtyChange?: (dirty: boolean) => void;
};

export function TeamAttendance({
  orderId, manager = false, editable = false, canClose = false, onSaved,
  startLabel, responsibleNames, onBack, onCancelAttendance, onDirtyChange,
}: Props) {
  const [description, setDescription] = useState("");
  const [photos, setPhotos] = useState<AttendancePhoto[]>([]);
  const [revision, setRevision] = useState<string | null>(null);
  const [closures, setClosures] = useState<AttendanceClosure[]>([]);
  const [warrantyDays, setWarrantyDays] = useState("");
  const [closing, setClosing] = useState(false);
  const [signature, setSignature] = useState<Signature>([]);
  const [signatureOpen, setSignatureOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [savedSnapshot, setSavedSnapshot] = useState("");
  const [confirmBack, setConfirmBack] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const dirty = loaded && (snapshot(description, photos) !== savedSnapshot || Boolean(signature.length));

  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  useEffect(() => {
    let active = true;
    const request = manager ? teamApi.managementAttendance(orderId) : teamApi.attendance(orderId);
    request.then(({ attendance }) => {
      if (active) {
        if (attendance) {
          setDescription(attendance.description);
          setPhotos(attendance.photos);
          setRevision(attendance.revision);
          setClosures(attendance.closures);
        }
        setSavedSnapshot(snapshot(attendance?.description ?? "", attendance?.photos ?? []));
        setLoaded(true);
      }
    }).catch((requestError: unknown) => {
      if (active) setError(errorMessage(requestError));
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [orderId, manager, attempt]);

  async function addPhotos(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    setError("");
    setNotice("");
    if (files.length + photos.length > 5) {
      setError("Selecione no máximo 5 fotos por atendimento.");
      return;
    }
    if (files.some((file) => !["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024 || file.size === 0 || file.name.length > 180)) {
      setError("Use fotos JPEG, PNG ou WebP de até 5 MB cada.");
      return;
    }
    setReading(true);
    try {
      const added = await Promise.all(files.map(readPhoto));
      setPhotos((current) => [...current, ...added]);
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setReading(false);
    }
  }

  async function save(close: boolean) {
    if (!description.trim()) {
      setError("Informe a descrição do que foi feito.");
      return;
    }
    if (close && !manager && signature.length === 0) {
      setError("Colete a assinatura do cliente.");
      return;
    }
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const base = { description, photos, previousRevision: revision };
      const input: TeamAttendanceInput = close
        ? {
            ...base,
            close: true,
            closure: {
              signature,
              warrantyDays: warrantyDays ? Number(warrantyDays) : null,
            },
          }
        : { ...base, close: false };
      const result = manager
        ? await teamApi.saveManagementAttendance(orderId, input)
        : await teamApi.saveAttendance(orderId, input);
      setDescription(result.attendance.description);
      setPhotos(result.attendance.photos);
      setRevision(result.attendance.revision);
      setClosures(result.attendance.closures);
      setSavedSnapshot(snapshot(result.attendance.description, result.attendance.photos));
      setClosing(false);
      setConfirmCancel(false);
      setNotice(close ? "Atendimento salvo e OS encerrada." : "Atendimento salvo.");
      onSaved?.(close, result.attendance);
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setSaving(false);
    }
  }

  async function cancelAttendance() {
    if (!onCancelAttendance) return;
    setSaving(true);
    setError("");
    try {
      await onCancelAttendance();
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="team-attendance" aria-label="Atendimento">
      {onBack ? (
        <div className="team-portal__detail-heading">
          <h2>Registrar atendimento</h2>
          <button aria-label="Voltar aos detalhes da ordem" className="team-portal__icon team-portal__detail-close"
            disabled={saving || reading} onClick={() => {
              if (dirty) {
                setConfirmBack(true);
              } else onBack();
            }} type="button"><span aria-hidden="true">×</span></button>
        </div>
      ) : <h3>Atendimento</h3>}
      {onBack && startLabel ? <p><strong>Início do atendimento:</strong> {startLabel}</p> : null}
      {confirmBack ? (
        <div className="team-confirm" role="group" aria-label="Confirmar saída">
          <p>Há alterações não salvas. Deseja descartá-las e voltar?</p>
          <Button type="button" variant="secondary" onClick={() => setConfirmBack(false)}>Continuar editando</Button>
          <Button type="button" onClick={onBack}>Descartar e voltar</Button>
        </div>
      ) : null}
      {loading ? <p role="status">Carregando atendimento...</p> : null}
      {error && !closing ? <p className="module-request-error" role="alert">{error}</p> : null}
      {!loading && !loaded ? (
        <Button type="button" variant="secondary" onClick={() => {
          setError("");
          setLoading(true);
          setAttempt((value) => value + 1);
        }}>Tentar carregar novamente</Button>
      ) : null}
      {notice ? <p className="team-notice" role="status">{notice}</p> : null}
      {!loading && loaded ? (
        editable ? (
          <div className="team-form">
            <label>Descrição do que foi feito
              <textarea disabled={saving || closing} maxLength={2000} onChange={(event) => setDescription(event.target.value)} placeholder="Descreva o serviço realizado" required rows={4} value={description} />
            </label>
            <label>Anexos
              <input accept="image/jpeg,image/png,image/webp" disabled={saving || reading || closing} multiple onChange={(event) => void addPhotos(event)} type="file" />
            </label>
            <p>Até 5 fotos JPEG, PNG ou WebP, de até 5 MB cada.</p>
            <PhotoList photos={photos} onRemove={(id) => setPhotos((current) => current.filter((photo) => photo.id !== id))} disabled={saving || reading || closing} />
            {responsibleNames ? (
              <div className="team-attendance__responsibles">
                <strong>Técnicos responsáveis</strong>
                <p>{responsibleNames.length ? responsibleNames.join(", ") : "Nenhum responsável atribuído."}</p>
              </div>
            ) : null}
            {onCancelAttendance && !closing ? (
              confirmCancel ? (
                <div className="team-confirm" role="group" aria-label="Confirmar cancelamento">
                  <p>Deseja cancelar esta OS? Os dados já salvos serão mantidos; alterações não salvas serão descartadas.</p>
                  <Button disabled={saving || reading} type="button" variant="secondary" onClick={() => setConfirmCancel(false)}>Não, continuar atendimento</Button>
                  <Button disabled={saving || reading} type="button" onClick={() => void cancelAttendance()}>
                    {saving ? "Cancelando..." : "Sim, cancelar OS"}
                  </Button>
                </div>
              ) : (
                <Button disabled={saving || reading} type="button" variant="secondary" onClick={() => setConfirmCancel(true)}>Cancelar atendimento</Button>
              )
            ) : null}
            {!closing ? <details className="team-save-menu">
              <summary>Salvar atendimento <span aria-hidden="true">⌄</span></summary>
              <div>
                <Button disabled={saving || reading} onClick={() => void save(false)} type="button">Salvar atendimento</Button>
                {canClose ? <Button disabled={saving || reading} onClick={() => {
                  if (!description.trim()) { setError("Informe a descrição do que foi feito."); return; }
                  setError("");
                  setClosing(true);
                }} type="button" variant="secondary">Salvar atendimento e encerrar OS</Button> : null}
              </div>
            </details> : (
              <div className="team-form team-closure">
                <h3>Encerrar ordem de serviço</h3>
                {error ? <p className="module-request-error" role="alert">{error}</p> : null}
                <label>Garantia em dias (opcional)
                  <input
                    disabled={saving}
                    min="1"
                    max="3650"
                    step="1"
                    onChange={(event) => setWarrantyDays(event.target.value)}
                    type="number"
                    value={warrantyDays}
                  />
                </label>
                <div>
                  <strong>Assinatura do cliente{manager ? " (opcional)" : ""}</strong>
                  {signature.length ? <SignatureDrawing className="team-signature-preview" signature={signature} /> : <p>Ainda não coletada.</p>}
                  <Button disabled={saving} type="button" variant="secondary" onClick={() => {
                    setError("");
                    setSignatureOpen(true);
                  }}>{signature.length ? "Refazer assinatura" : "Coletar assinatura"}</Button>
                </div>
                <Button disabled={saving} type="button" onClick={() => void save(true)}>
                  {saving ? "Salvando..." : "Salvar atendimento e encerrar OS"}
                </Button>
                <Button disabled={saving} type="button" variant="secondary" onClick={() => {
                  setClosing(false); setSignature([]); setError("");
                }}>Voltar ao atendimento</Button>
              </div>
            )}
            {!canClose ? <p>Você não tem permissão para encerrar a OS.</p> : null}
          </div>
        ) : revision ? (
          <>
            <p className="team-attendance__description">{description}</p>
            <PhotoList photos={photos} />
          </>
        ) : <p>Nenhum atendimento registrado.</p>
      ) : null}
      {closures.length ? (
        <div className="team-closure-history">
          <h3>Encerramentos registrados</h3>
          {closures.map((closure) => (
            <article key={closure.id}>
              <p><strong>Registrado por:</strong> {closure.employeeName} · {new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(closure.closedAt))}</p>
              <p><strong>Atendimento:</strong> {closure.description}</p>
              {manager && closure.cause ? <p><strong>Causa:</strong> {closure.cause}</p> : null}
              {manager && closure.solution ? <p><strong>Solução:</strong> {closure.solution}</p> : null}
              <strong>Assinatura do cliente</strong>
              {closure.signature.length ? (
                <SignatureDrawing className="team-signature-preview" signature={closure.signature} />
              ) : <p>Não coletada.</p>}
            </article>
          ))}
        </div>
      ) : null}
      {signatureOpen ? <SignatureDialog initial={signature} onSave={(value) => {
        setSignature(value); setSignatureOpen(false); setError("");
      }} onCancel={() => setSignatureOpen(false)} /> : null}
    </section>
  );
}

function PhotoList({ photos, onRemove, disabled = false }: {
  photos: AttendancePhoto[]; onRemove?: (id: string) => void; disabled?: boolean;
}) {
  return photos.length ? (
    <ul className="team-attendance__photos">
      {photos.map((photo) => (
        <li key={photo.id}>
          <a href={`data:${photo.type};base64,${photo.data}`} download={photo.name}>
            <img src={`data:${photo.type};base64,${photo.data}`} alt="" />
            <span>{photo.name}</span>
          </a>
          {onRemove ? <button disabled={disabled} onClick={() => onRemove(photo.id)} type="button">Remover</button> : null}
        </li>
      ))}
    </ul>
  ) : null;
}

function readPhoto(file: File): Promise<AttendancePhoto> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Não foi possível ler a foto selecionada."));
    reader.onload = () => {
      if (typeof reader.result !== "string") {
        reject(new Error("Não foi possível ler a foto selecionada."));
        return;
      }
      const type = file.type;
      if (type !== "image/jpeg" && type !== "image/png" && type !== "image/webp") {
        reject(new Error("Formato de foto não suportado."));
        return;
      }
      resolve({ id: crypto.randomUUID(), name: file.name, type, data: reader.result.split(",")[1] ?? "" });
    };
    reader.readAsDataURL(file);
  });
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Não foi possível concluir a operação.";
}

function snapshot(description: string, photos: AttendancePhoto[]) {
  return JSON.stringify([description, photos.map((photo) => photo.id)]);
}
