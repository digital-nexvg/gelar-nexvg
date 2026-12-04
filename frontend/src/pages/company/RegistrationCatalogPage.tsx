import { Link, useOutletContext } from "react-router-dom";
import { ModuleIcon } from "../../components/ModuleIcon";
import { PageHeader } from "../../components/PageHeader";
import type { CompanySessionUser } from "../../services/api";
import { getRegistrationOptions } from "../../types/navigation";

export function RegistrationCatalogPage() {
  const sessionUser = useOutletContext<CompanySessionUser>();
  const isAutomotive = sessionUser.company.segment === "automotive";
  const registrationOptions = getRegistrationOptions(
    sessionUser.company.segment,
  );

  return (
    <div className="module-page">
      <PageHeader
        eyebrow="Ações rápidas"
        title="Cadastros"
        description={
          isAutomotive
            ? "Escolha o que deseja adicionar à operação da sua loja automotiva."
            : "Escolha o que deseja adicionar à operação da sua empresa."
        }
      />

      <section
        aria-label="Opções de cadastro"
        className="registration-options"
      >
        {registrationOptions.map((option) => (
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

    </div>
  );
}
