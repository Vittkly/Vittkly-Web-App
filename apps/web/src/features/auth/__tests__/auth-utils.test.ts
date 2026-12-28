import { describe, expect, it } from "vitest";
import { maskContact } from "../utils/contact-mask";
import { splitPhoneForInput } from "../utils/phone-split";

describe("maskContact", () => {
  it("enmascara correos dejando solo los 2 primeros caracteres y el dominio", () => {
    expect(maskContact("roberto.diaz@empresa.pe", "correo")).toBe(
      "ro••••@empresa.pe",
    );
    expect(maskContact("a@vittkly.com", "correo")).toBe("a••••@vittkly.com");
  });

  it("retorna el valor original si el correo no contiene usuario o dominio", () => {
    expect(maskContact("sin-arroba", "correo")).toBe("sin-arroba");
    expect(maskContact("@dominio.com", "correo")).toBe("@dominio.com");
    expect(maskContact("usuario@", "correo")).toBe("usuario@");
  });

  it("enmascara celulares mostrando prefijo de 3 caracteres y 2 últimos dígitos", () => {
    expect(maskContact("+51987654321", "celular")).toBe("+51 ••• ••21");
    expect(maskContact("  987654321  ", "celular")).toBe("987 ••• ••21");
  });

  it("no enmascara cadenas de celular muy cortas (< 6 caracteres)", () => {
    expect(maskContact("12345", "celular")).toBe("12345");
  });
});

describe("splitPhoneForInput", () => {
  it("retorna +51 y cadena vacía para valores nulos, indefinidos o en blanco", () => {
    expect(splitPhoneForInput(null)).toEqual({
      countryPrefix: "+51",
      localPhone: "",
    });
    expect(splitPhoneForInput(undefined)).toEqual({
      countryPrefix: "+51",
      localPhone: "",
    });
    expect(splitPhoneForInput("   ")).toEqual({
      countryPrefix: "+51",
      localPhone: "",
    });
  });

  it("separa correctamente prefijos E.164 priorizando códigos más largos", () => {
    expect(splitPhoneForInput("+51987654321")).toEqual({
      countryPrefix: "+51",
      localPhone: "987654321",
    });
    expect(splitPhoneForInput("+593 99 123 4567")).toEqual({
      countryPrefix: "+593",
      localPhone: "991234567",
    });
    expect(splitPhoneForInput("+1 (305) 555-0199")).toEqual({
      countryPrefix: "+1",
      localPhone: "3055550199",
    });
  });

  it("usa +51 como respaldo y elimina separadores cuando no reconoce prefijo internacional", () => {
    expect(splitPhoneForInput("987 654-321")).toEqual({
      countryPrefix: "+51",
      localPhone: "987654321",
    });
  });
});
