import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Navigate, useOutletContext } from "react-router-dom";
import { Button } from "../../components/Button";
import { PageHeader } from "../../components/PageHeader";
import type { CompanySessionUser } from "../../services/api";
import { teamApi, type TeamEmployee, type TeamPermissions } from "../../services/teamApi";
import "../../styles/team.css";

const initialPermissions: TeamPermissions = {
  viewAllOrders: false,
  updateStatus: false,
  addNotes: false,
};

export function TeamManagementPage() {
  const sessionUser = useOutletContext<CompanySessionUser>();
  const [employees, setEmployees] = useState<TeamEmployee[]>([]);
  const [companyCode, setCompanyCode] = useState("");
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<TeamEmployee | null>(null);
  const [name, setName] = useState("");
  const [login, setLogin] = useState("");
  const [jobTitle, setJobTitle] = useState("");
  const [password, setPassword] = useState("");
  const [status, setStatus] = useState<TeamEmployee["status"]>("active");
  const [permissions, setPermissions] = useState(initialPermissions);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const result = await teamApi.management();
    setEmployees(result.employees);
    setCompanyCode(result.companyCode);
  }, []);

  useEffect(() => {
    if (sessionUser.company.segment === "climatization") {
      void load()
        .catch((requestError: unknown) => setError(errorMessage(requestError)))
        .finally(() => setLoading(false));
    }
  }, [load, sessionUser.company.segment]);

  if (sessionUser.company.segment !== "climatization") return <Navigate to="/app" replace />;

  function clearForm() {
    setEditing(null);
    setName("");
    setLogin("");
    setJobTitle("");
    setPassword("");
    setStatus("active");
    setPermissions(initialPermissions);
  }

  function editEmployee(employee: TeamEmployee) {
    setEditing(employee);
    setName(employee.name);
    setLogin(employee.login);
    setJobTitle(employee.jobTitle);
    setStatus(employee.status);
    setPermissions(employee.permissions);
    setPassword("");
    setError("");
    setNotice("");
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const input = { name, login, jobTitle, permissions };
      if (editing) {
        await teamApi.updateEmployee(editing.id, { ...input, status });
      } else {
        await teamApi.createEmployee({ ...input, password });
      }
      clearForm();
      await load();
      setNotice("Funcionário salvo.");
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setSaving(false);
    }
  }

  async function resetPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await teamApi.resetPassword(editing.id, password);
      setPassword("");
      setNotice("Senha redefinida. As sessões anteriores foram encerradas.");
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="module-page">
      <PageHeader eyebrow="Gestão da empresa" title="Equipe"
        description="Gerencie os acessos individuais da equipe de campo." />
      <section className="panel team-panel">
        <h2>Código da empresa</h2>
        <p>Informe este código à equipe para entrar no Portal da Equipe.</p>
        <strong className="team-code">{companyCode || (loading ? "Carregando..." : "Indisponível")}</strong>
        <p>Endereço de acesso: <a href="/equipe/login">Portal da Equipe</a></p>
      </section>
      {error ? <p className="module-request-error" role="alert">{error}</p> : null}
      {notice ? <p className="team-notice" role="status">{notice}</p> : null}
      <section className="panel team-panel">
        <h2>Funcionários cadastrados</h2>
        {loading ? <p>Carregando equipe...</p> : !companyCode ? (
          <p>Não foi possível carregar a equipe.</p>
        ) : employees.length === 0 ? <p>Nenhum funcionário cadastrado.</p> : (
          <ul className="team-employee-list">
            {employees.map((employee) => (
              <li key={employee.id}>
                <div>
                  <strong>{employee.name}</strong>
                  <span>{employee.jobTitle} · {employee.login} · {employee.status === "active" ? "Ativo" : "Inativo"}</span>
                </div>
                <Button type="button" variant="secondary" onClick={() => editEmployee(employee)}>
                  Editar
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="panel team-panel">
        <h2>{editing ? `Editar ${editing.name}` : "Cadastrar funcionário"}</h2>
        <form className="team-form" onSubmit={(event) => void save(event)}>
          <label>Nome completo
            <input maxLength={120} minLength={2} onChange={(event) => setName(event.target.value)} required value={name} />
          </label>
          <label>Identificador de acesso
            <input autoComplete="off" maxLength={80} minLength={3} onChange={(event) => setLogin(event.target.value)} required value={login} />
          </label>
          <label>Função
            <input maxLength={80} minLength={2} onChange={(event) => setJobTitle(event.target.value)} required value={jobTitle} />
          </label>
          {editing ? (
            <label>Situação
              <select onChange={(event) => setStatus(event.target.value === "active" ? "active" : "blocked")} value={status}>
                <option value="active">Ativo</option>
                <option value="blocked">Inativo</option>
              </select>
            </label>
          ) : (
            <label>Senha inicial (mínimo 8 caracteres)
              <input autoComplete="new-password" maxLength={72} minLength={8} onChange={(event) => setPassword(event.target.value)} required type="password" value={password} />
            </label>
          )}
          <fieldset>
            <legend>Permissões</legend>
            <p>Por padrão, o funcionário só visualiza as OS atribuídas.</p>
            {([
              ["viewAllOrders", "Visualizar todas as ordens"],
              ["updateStatus", "Atualizar status das ordens acessíveis"],
              ["addNotes", "Registrar observações nas ordens acessíveis"],
            ] as const).map(([key, label]) => (
              <label className="team-checkbox" key={key}>
                <input checked={permissions[key]} onChange={(event) =>
                  setPermissions((current) => ({ ...current, [key]: event.target.checked }))
                } type="checkbox" />
                {label}
              </label>
            ))}
          </fieldset>
          <div className="team-actions">
            <Button disabled={saving} type="submit">{saving ? "Salvando..." : "Salvar funcionário"}</Button>
            {editing ? <Button type="button" variant="secondary" onClick={clearForm}>Cancelar edição</Button> : null}
          </div>
        </form>
        {editing ? (
          <form className="team-form team-password-form" onSubmit={(event) => void resetPassword(event)}>
            <label>Redefinir senha (mínimo 8 caracteres)
              <input autoComplete="new-password" maxLength={72} minLength={8} onChange={(event) => setPassword(event.target.value)} required type="password" value={password} />
            </label>
            <Button disabled={saving} type="submit" variant="secondary">Redefinir senha</Button>
          </form>
        ) : null}
      </section>
    </div>
  );
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Não foi possível concluir a operação.";
}
