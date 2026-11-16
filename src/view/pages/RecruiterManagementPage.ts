import { RecruiterService } from "../../services/RecruiterService";
import { ApiError, sharedSessionService } from "../../services/SessionService";
import type { CreateRecruiterInput, RecruiterResponse } from "../../types/RecruiterResponse";

export function RecruiterManagementPage(service: RecruiterService = new RecruiterService()): HTMLElement {
  const section = document.createElement("section");
  section.className = "recruiter-management-page";
  const title = document.createElement("h1");
  title.textContent = "Gestão de recrutadores";
  const form = document.createElement("form");
  form.noValidate = true;
  const fields: Record<keyof CreateRecruiterInput, HTMLInputElement | HTMLTextAreaElement> = {
    name: input("Nome", "text", 120), area: input("Área", "text", 100), description: textarea("Descrição", 2000),
    email: input("E-mail", "email"), cpf: input("CPF"), birthDate: input("Nascimento", "date"),
    password: input("Senha", "password"),
  };
  Object.entries(fields).forEach(([name, element]) => {
    element.name = name;
    element.className = "form-control";
    const label = document.createElement("label");
    label.className = "form-field";
    label.textContent = name === "birthDate" ? "Nascimento" : element.getAttribute("aria-label") ?? name;
    label.appendChild(element);
    form.appendChild(label);
  });
  const submit = document.createElement("button");
  submit.type = "submit";
  submit.textContent = "Criar recrutador";
  const status = document.createElement("p");
  status.setAttribute("aria-live", "polite");
  const list = document.createElement("div");
  list.className = "recruiter-list";
  form.append(submit, status);
  section.append(title, form, list);
  if (sharedSessionService.getUser()?.type !== "company") {
    form.hidden = true;
    list.textContent = "Apenas empresas podem gerenciar recrutadores.";
    return section;
  }

  const render = (items: RecruiterResponse[]): void => {
    list.replaceChildren();
    if (!items.length) { list.textContent = "Nenhum recrutador cadastrado."; return; }
    items.forEach((item) => {
      const card = document.createElement("article");
      const text = document.createElement("p");
      text.textContent = `${item.nome} - ${item.email} - ${item.area} - ${item.descricao} - ${item.ativo ? "Ativo" : "Inativo"}`;
      card.appendChild(text);
      if (item.ativo) {
        const deactivate = document.createElement("button");
        deactivate.type = "button";
        deactivate.textContent = "Desativar";
        deactivate.addEventListener("click", () => {
          if (!window.confirm("Desativar este recrutador?")) return;
          void service.desativar(item.id).then((deactivated) => {
            if (!deactivated) throw new Error("Desativação não confirmada");
            return load();
          }).catch(() => { status.textContent = "Não foi possível desativar."; });
        });
        card.appendChild(deactivate);
      }
      list.appendChild(card);
    });
  };
  const load = async (): Promise<void> => {
    list.textContent = "Carregando recrutadores...";
    try { render(await service.listar()); }
    catch { list.textContent = "Não foi possível carregar recrutadores."; }
  };
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const inputData = Object.fromEntries(
      (Object.keys(fields) as Array<keyof CreateRecruiterInput>).map((key) => [key, fields[key].value]),
    ) as unknown as CreateRecruiterInput;
    const invalid = validarCadastro(inputData, fields.email.validity.typeMismatch);
    if (invalid) {
      const [field, message] = invalid;
      status.textContent = message;
      fields[field].focus();
      return;
    }

    status.textContent = "";
    submit.disabled = true;
    void service.criar(inputData).then(() => {
      status.textContent = "Recrutador criado com sucesso.";
      form.reset();
      fields.cpf.value = "";
      fields.password.value = "";
      return load();
    }).catch((error: unknown) => {
      status.textContent = error instanceof ApiError && error.status === 409
        ? "E-mail ou CPF já cadastrado." : "Não foi possível criar o recrutador.";
    }).finally(() => { submit.disabled = false; });
  });
  void load();
  return section;
}

function input(label: string, type = "text", maxLength?: number): HTMLInputElement {
  const element = document.createElement("input");
  element.type = type;
  element.setAttribute("aria-label", label);
  element.required = true;
  if (maxLength) element.maxLength = maxLength;
  if (type === "password") element.minLength = 8;
  return element;
}
function textarea(label: string, maxLength?: number): HTMLTextAreaElement {
  const element = document.createElement("textarea");
  element.setAttribute("aria-label", label);
  element.required = true;
  if (maxLength) element.maxLength = maxLength;
  return element;
}

function validarCadastro(
  data: CreateRecruiterInput,
  emailInvalido: boolean,
): [keyof CreateRecruiterInput, string] | undefined {
  if (data.name.trim().length < 2) return ["name", "Nome: informe pelo menos 2 caracteres."];
  if (data.area.trim().length < 2) return ["area", "Área: informe pelo menos 2 caracteres."];
  if (!data.description.trim()) return ["description", "Descrição: preencha este campo."];
  if (emailInvalido || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(data.email.trim())) {
    return ["email", "E-mail: informe um endereço válido."];
  }
  if (!cpfValido(data.cpf)) return ["cpf", "CPF: confira os 11 dígitos e os dígitos verificadores."];

  const limite = new Date();
  limite.setFullYear(limite.getFullYear() - 18);
  const dataLimite = [
    limite.getFullYear(), String(limite.getMonth() + 1).padStart(2, "0"),
    String(limite.getDate()).padStart(2, "0"),
  ].join("-");
  if (!data.birthDate || data.birthDate > dataLimite) {
    return ["birthDate", "Nascimento: informe uma data válida e idade mínima de 18 anos."];
  }

  const bytes = new TextEncoder().encode(data.password).length;
  if (bytes > 72) return ["password", "Senha muito longa. Encurte a senha e tente novamente."];
  if (bytes < 8 || !/\p{L}/u.test(data.password) || !/\p{Nd}/u.test(data.password)) {
    return ["password", "Senha: use pelo menos 8 caracteres, incluindo uma letra e um número."];
  }
}

function cpfValido(value: string): boolean {
  const cpf = value.replace(/\D/g, "");
  if (!/^[0-9 .()\-]+$/.test(value) || cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;

  for (const position of [9, 10]) {
    const sum = [...cpf.slice(0, position)].reduce(
      (total, digit, index) => total + Number(digit) * (position + 1 - index), 0,
    );
    const remainder = (sum * 10) % 11;
    if (Number(cpf[position]) !== (remainder === 10 ? 0 : remainder)) return false;
  }
  return true;
}
