import { Link } from "react-router-dom";
import { ModuleIcon } from "../../components/ModuleIcon";
import { PageHeader } from "../../components/PageHeader";
import { REGISTRATION_OPTIONS } from "../../types/navigation";

export function RegistrationCatalogPage() {
  return (
    <div className="module-page">
      <PageHeader
        eyebrow="Ações rápidas"
        title="Cadastros"
        description="Escolha o que deseja adicionar à operação da sua empresa."
      />

      <section
        aria-label="Opções de cadastro"
        className="registration-options"
      >
        {REGISTRATION_OPTIONS.map((option) => (
          <Link
            className="registration-option"
            key={option.to}
            to={option.to}
          >
            <span className="registration-option__icon">
              <ModuleIcon name={option.icon} />
            </span>
            <span className="registration-option__copy">
              <strong>{option.label}</strong>
              <span>{option.description}</span>
            </span>
            <span aria-hidden="true" className="registration-option__arrow">
              →
            </span>
          </Link>
        ))}
      </section>

      <aside className="registration-demo-note">
        Os formulários são demonstrativos. Sem backend, os envios não são
        gravados nem compartilhados com outros usuários.
      </aside>
    </div>
  );
}
