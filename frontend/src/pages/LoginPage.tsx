import { useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Brand } from "../components/Brand";
import { Button } from "../components/Button";
import { ApiError, apiRequest, jsonBody, type SessionUser } from "../services/api";

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [notice, setNotice] = useState(
    location.state?.passwordReset
      ? "Sua senha foi redefinida. Entre com a nova senha."
      : "",
  );
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice("");
    setSubmitting(true);
    try {
      const { user } = await apiRequest<{ user: SessionUser }>(
        "/client/auth/login",
        {
          method: "POST",
          ...jsonBody({ login, password }),
        },
      );
      if (user.role !== "company_user") {
        setNotice("Este acesso não pertence a uma conta empresarial.");
        return;
      }
      navigate(user.mustChangePassword ? "/change-password" : "/app", {
        replace: true,
      });
    } catch (error) {
      setNotice(
        error instanceof ApiError
          ? error.message
          : "Não foi possível conectar ao servidor local. Verifique se a API está em execução.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="access-layout__main">
      <div className="login-page">
        <section className="login-page__intro" aria-labelledby="welcome-title">
          <Brand subtitle="Área do cliente" />
          <div className="login-page__message">
            <span className="login-page__eyebrow">NEXVG HUB</span>
            <h1 id="welcome-title">
              Sua operação
              <br />
              em boas mãos.
            </h1>
            <p>
              Acesse seu espaço de gestão e tenha sua empresa sempre por perto.
            </p>
          </div>
          <div className="login-page__note">
            <span className="login-page__note-icon" aria-hidden="true">
              ✓
            </span>
            Para climatização, refrigeração e lojas automotivas
          </div>
        </section>

        <section className="login-card" aria-labelledby="login-title">
          <div className="login-card__heading">
            <span className="login-card__eyebrow">Bem-vindo de volta</span>
            <h2 id="login-title">Acesse sua conta</h2>
            <p>Entre com seus dados de acesso para continuar.</p>
          </div>

          <form className="login-form" onSubmit={handleSubmit}>
            <label className="login-form__field" htmlFor="login">
              <span>E-mail ou usuário</span>
              <input
                autoComplete="username"
                id="login"
                name="login"
                onChange={(event) => setLogin(event.target.value)}
                placeholder="seu@email.com"
                required
                value={login}
              />
            </label>

            <label className="login-form__field" htmlFor="password">
              <span>Senha</span>
              <span className="login-form__password">
                <input
                  autoComplete="current-password"
                  id="password"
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

            <div className="login-form__options">
              <label className="login-form__remember">
                <input name="remember" type="checkbox" />
                <span>Manter conectado</span>
              </label>
              <Link
                className="login-form__help"
                to="/forgot-password"
              >
                Esqueceu a senha?
              </Link>
            </div>

            <Button
              className="login-form__submit"
              disabled={submitting}
              type="submit"
            >
              {submitting ? "Verificando..." : "Entrar na plataforma"}
              <span aria-hidden="true">→</span>
            </Button>

            <p aria-live="polite" className="login-form__notice" role="status">
              {notice}
            </p>
          </form>

          <p className="login-card__support">
            Ainda não tem acesso? <span>Fale com a equipe da sua empresa.</span>
          </p>
        </section>
      </div>
      <footer className="login-footer">
        <span>© NEXVG HUB</span>
        <span>Plataforma de Gestão Empresarial</span>
      </footer>
    </main>
  );
}
