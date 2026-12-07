import { useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Brand } from "../components/Brand";
import { Button } from "../components/Button";
import { ApiError, apiRequest, jsonBody } from "../services/api";

export function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    setError("");
    setSubmitting(true);
    try {
      const response = await apiRequest<{ message: string }>(
        "/client/auth/forgot-password",
        {
          method: "POST",
          ...jsonBody({ email }),
        },
      );
      setMessage(response.message);
    } catch (requestError) {
      setError(
        requestError instanceof ApiError
          ? requestError.message
          : "Não foi possível conectar ao servidor. Tente novamente.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="password-reset-page">
      <Brand subtitle="Área do cliente" />
      <section className="login-card" aria-labelledby="forgot-password-title">
        <div className="login-card__heading">
          <span className="login-card__eyebrow">Recuperação de acesso</span>
          <h1 id="forgot-password-title">Esqueceu sua senha?</h1>
          <p>
            Informe o e-mail cadastrado na sua conta. Se ele estiver associado
            a um acesso ativo, enviaremos um link para criar uma nova senha.
          </p>
        </div>
        <form className="login-form" onSubmit={handleSubmit}>
          <label className="login-form__field" htmlFor="recovery-email">
            <span>E-mail cadastrado</span>
            <input
              autoComplete="email"
              id="recovery-email"
              maxLength={254}
              onChange={(event) => setEmail(event.target.value)}
              required
              type="email"
              value={email}
            />
          </label>
          {error ? (
            <p
              className="login-form__notice login-form__notice--error"
              role="alert"
            >
              {error}
            </p>
          ) : null}
          {message ? (
            <p className="password-reset-page__message" role="status">
              {message}
            </p>
          ) : null}
          <Button
            className="login-form__submit"
            disabled={submitting}
            type="submit"
          >
            {submitting ? "Enviando..." : "Enviar link de recuperação"}
            <span aria-hidden="true">→</span>
          </Button>
        </form>
        <p className="password-reset-page__back">
          <Link className="login-form__help" to="/login">
            Voltar para entrar
          </Link>
        </p>
      </section>
    </main>
  );
}

export function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const token = searchParams.get("token") ?? "";
  const [newPassword, setNewPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (newPassword !== confirmation) {
      setError("As senhas não coincidem.");
      return;
    }

    setSubmitting(true);
    try {
      await apiRequest("/client/auth/reset-password", {
        method: "POST",
        ...jsonBody({ token, newPassword }),
      });
      navigate("/login", { replace: true, state: { passwordReset: true } });
    } catch (requestError) {
      setError(
        requestError instanceof ApiError
          ? requestError.message
          : "Não foi possível conectar ao servidor. Tente novamente.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="password-reset-page">
      <Brand subtitle="Área do cliente" />
      <section className="login-card" aria-labelledby="reset-password-title">
        <div className="login-card__heading">
          <span className="login-card__eyebrow">Nova senha</span>
          <h1 id="reset-password-title">Redefina sua senha</h1>
          <p>Crie uma senha nova para voltar a acessar sua conta.</p>
        </div>
        {token ? (
          <form className="login-form" onSubmit={handleSubmit}>
            <label className="login-form__field" htmlFor="new-password">
              <span>Nova senha</span>
              <input
                autoComplete="new-password"
                id="new-password"
                maxLength={72}
                minLength={12}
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
                maxLength={72}
                minLength={12}
                onChange={(event) => setConfirmation(event.target.value)}
                required
                type="password"
                value={confirmation}
              />
            </label>
            {error ? (
              <p
                className="login-form__notice login-form__notice--error"
                role="alert"
              >
                {error}
              </p>
            ) : null}
            <p className="password-reset-page__hint">
              Use entre 12 e 72 caracteres.
            </p>
            <Button
              className="login-form__submit"
              disabled={submitting}
              type="submit"
            >
              {submitting ? "Salvando..." : "Criar nova senha"}
              <span aria-hidden="true">→</span>
            </Button>
          </form>
        ) : (
          <div className="password-reset-page__invalid">
            <p>
              Este link está incompleto ou inválido. Solicite uma nova
              redefinição.
            </p>
            <Link className="login-form__help" to="/forgot-password">
              Solicitar novo link
            </Link>
          </div>
        )}
      </section>
    </main>
  );
}
