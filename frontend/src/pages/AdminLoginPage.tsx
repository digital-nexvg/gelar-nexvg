import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { Brand } from "../components/Brand";
import { Button } from "../components/Button";
import { APP_ROUTES } from "../types/navigation";
import { ApiError, apiRequest, jsonBody } from "../services/api";

export function AdminLoginPage() {
  const navigate = useNavigate();
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await apiRequest("/admin/auth/login", {
        method: "POST",
        ...jsonBody({ login, password }),
      });
      navigate(APP_ROUTES.platformAdmin, { replace: true });
    } catch (requestError) {
      setError(
        requestError instanceof ApiError
          ? requestError.message
          : "Não foi possível conectar ao servidor local. Verifique se a API está em execução.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="access-layout__main">
      <div className="login-page">
        <section className="login-page__intro" aria-labelledby="admin-welcome-title">
          <Brand subtitle="Portal administrativo" />
          <div className="login-page__message">
            <span className="login-page__eyebrow">Ambiente NEXVG</span>
            <h1 id="admin-welcome-title">
              Administração
              <br />
              da plataforma.
            </h1>
            <p>
              Entre para acessar o ambiente de administração do Gelar NexVG.
            </p>
          </div>
          <div className="login-page__note">
            <span className="login-page__note-icon" aria-hidden="true">
              N
            </span>
            NEXVG Digital Solutions
          </div>
        </section>

        <section className="login-card" aria-labelledby="admin-login-title">
          <div className="login-card__heading">
            <span className="login-card__eyebrow">Acesso da equipe</span>
            <h2 id="admin-login-title">Entrar como administrador</h2>
            <p>Informe seu usuário e senha para continuar.</p>
          </div>

          <form className="login-form" onSubmit={handleSubmit}>
            <label className="login-form__field" htmlFor="admin-login">
              <span>Usuário</span>
              <input
                autoComplete="username"
                id="admin-login"
                name="login"
                onChange={(event) => setLogin(event.target.value)}
                placeholder="Seu usuário administrativo"
                required
                value={login}
              />
            </label>

            <label className="login-form__field" htmlFor="admin-password">
              <span>Senha</span>
              <span className="login-form__password">
                <input
                  autoComplete="current-password"
                  id="admin-password"
                  name="password"
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Digite sua senha"
                  required
                  type={passwordVisible ? "text" : "password"}
                  value={password}
                />
                <button
                  aria-label={passwordVisible ? "Ocultar senha" : "Mostrar senha"}
                  aria-pressed={passwordVisible}
                  className="login-form__toggle"
                  onClick={() => setPasswordVisible((visible) => !visible)}
                  type="button"
                >
                  {passwordVisible ? "Ocultar" : "Mostrar"}
                </button>
              </span>
            </label>

            {error ? (
              <p className="login-form__notice" role="alert">
                {error}
              </p>
            ) : null}

            <Button
              className="login-form__submit"
              disabled={submitting}
              type="submit"
            >
              {submitting ? "Verificando..." : "Acessar administração"}
              <span aria-hidden="true">→</span>
            </Button>
          </form>
        </section>
      </div>
      <footer className="login-footer">
        <span>© Gelar NexVG</span>
        <span>Área administrativa</span>
      </footer>
    </main>
  );
}
