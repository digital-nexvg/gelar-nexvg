import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { Brand } from "../components/Brand";
import { Button } from "../components/Button";
import { ApiError, apiRequest, jsonBody } from "../services/api";

export function ChangePasswordPage() {
  const navigate = useNavigate();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    if (newPassword !== confirmation) {
      setError("As senhas novas não coincidem.");
      return;
    }

    setSubmitting(true);
    try {
      await apiRequest("/client/auth/change-password", {
        method: "POST",
        ...jsonBody({ currentPassword, newPassword }),
      });
      navigate("/app", { replace: true });
    } catch (requestError) {
      setError(
        requestError instanceof ApiError
          ? requestError.message
          : "Não foi possível conectar à API local.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="access-layout__main">
      <div className="password-change-page">
        <Brand subtitle="Área do cliente" />
        <section className="login-card" aria-labelledby="password-change-title">
          <div className="login-card__heading">
            <span className="login-card__eyebrow">Primeiro acesso</span>
            <h1 id="password-change-title">Crie sua nova senha</h1>
            <p>
              Para proteger sua conta, troque a senha provisória para continuar.
            </p>
          </div>
          <form className="login-form" onSubmit={handleSubmit}>
            <label className="login-form__field" htmlFor="current-password">
              <span>Senha provisória atual</span>
              <input
                autoComplete="current-password"
                id="current-password"
                onChange={(event) => setCurrentPassword(event.target.value)}
                required
                type="password"
                value={currentPassword}
              />
            </label>
            <label className="login-form__field" htmlFor="new-password">
              <span>Nova senha</span>
              <input
                autoComplete="new-password"
                id="new-password"
                minLength={12}
                maxLength={72}
                onChange={(event) => setNewPassword(event.target.value)}
                required
                type="password"
                value={newPassword}
              />
            </label>
            <label className="login-form__field" htmlFor="confirm-password">
              <span>Confirme a nova senha</span>
              <input
                autoComplete="new-password"
                id="confirm-password"
                minLength={12}
                maxLength={72}
                onChange={(event) => setConfirmation(event.target.value)}
                required
                type="password"
                value={confirmation}
              />
            </label>
            {error ? (
              <p className="login-form__notice login-form__notice--error" role="alert">
                {error}
              </p>
            ) : null}
            <p className="password-change-page__hint">
              Use entre 12 e 72 caracteres. A senha será armazenada como hash
              no backend.
            </p>
            <Button className="login-form__submit" disabled={submitting} type="submit">
              {submitting ? "Salvando..." : "Alterar senha"}
              <span aria-hidden="true">→</span>
            </Button>
          </form>
        </section>
      </div>
    </main>
  );
}
