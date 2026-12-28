import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import {
  formatUbigeoCiudad,
  getPeruDepartments,
  getPeruDistricts,
  getPeruProvinces,
} from "@vittkly/shared";
import { UbigeoSelectGroup } from "../UbigeoSelectGroup";

describe("UbigeoSelectGroup — cascada peruana Departamento -> Provincia -> Distrito", () => {
  it("renderiza los departamentos, provincias y distritos de Perú con el placeholder 'Elegir distrito'", () => {
    render(
      <UbigeoSelectGroup
        departamento="Lima"
        provincia="Lima"
        distrito=""
        onChange={vi.fn()}
      />,
    );

    const depSelect = screen.getByLabelText(
      "DEPARTAMENTO",
    ) as HTMLSelectElement;
    const provSelect = screen.getByLabelText("PROVINCIA") as HTMLSelectElement;
    const distSelect = screen.getByLabelText("DISTRITO") as HTMLSelectElement;

    const departments = getPeruDepartments();
    expect(depSelect.options).toHaveLength(departments.length);
    expect(depSelect.value).toBe("Lima");

    const provinces = getPeruProvinces("Lima");
    expect(provSelect.options).toHaveLength(provinces.length);
    expect(provSelect.value).toBe("Lima");

    const districts = getPeruDistricts("Lima", "Lima");
    // +1 por la opción placeholder "Elegir distrito"
    expect(distSelect.options).toHaveLength(districts.length + 1);
    expect(distSelect.value).toBe("");
    expect(distSelect.options[0]?.textContent).toBe("Elegir distrito");
  });

  it("en cascada: cambiar Departamento selecciona primera provincia y limpia Distrito; cambiar Provincia limpia Distrito", () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <UbigeoSelectGroup
        departamento="Lima"
        provincia="Lima"
        distrito="Miraflores"
        onChange={onChange}
      />,
    );

    fireEvent.change(screen.getByLabelText("DEPARTAMENTO"), {
      target: { value: "Arequipa" },
    });
    const firstArequipaProv = getPeruProvinces("Arequipa")[0] ?? "";
    expect(onChange).toHaveBeenLastCalledWith({
      departamento: "Arequipa",
      provincia: firstArequipaProv,
      distrito: "",
      ciudad: formatUbigeoCiudad("Arequipa", firstArequipaProv, ""),
    });

    rerender(
      <UbigeoSelectGroup
        departamento="Arequipa"
        provincia={firstArequipaProv}
        distrito="Cayma"
        onChange={onChange}
      />,
    );
    const secondProv = getPeruProvinces("Arequipa")[1] ?? firstArequipaProv;
    fireEvent.change(screen.getByLabelText("PROVINCIA"), {
      target: { value: secondProv },
    });
    expect(onChange).toHaveBeenLastCalledWith({
      departamento: "Arequipa",
      provincia: secondProv,
      distrito: "",
      ciudad: formatUbigeoCiudad("Arequipa", secondProv, ""),
    });

    const firstDist = getPeruDistricts("Arequipa", secondProv)[0] ?? "";
    rerender(
      <UbigeoSelectGroup
        departamento="Arequipa"
        provincia={secondProv}
        distrito=""
        onChange={onChange}
      />,
    );
    fireEvent.change(screen.getByLabelText("DISTRITO"), {
      target: { value: firstDist },
    });
    expect(onChange).toHaveBeenLastCalledWith({
      departamento: "Arequipa",
      provincia: secondProv,
      distrito: firstDist,
      ciudad: formatUbigeoCiudad("Arequipa", secondProv, firstDist),
    });
  });

  it("emite inputs ocultos cuando includeHiddenCiudadInput=true y enlaza distritoError por ARIA", () => {
    const { container, rerender } = render(
      <UbigeoSelectGroup
        departamento="Lima"
        provincia="Lima"
        distrito="Surco"
        idPrefix="emp-ubigeo"
        includeHiddenCiudadInput
        distritoError="Selecciona un distrito válido."
        onChange={vi.fn()}
      />,
    );

    const hiddenCiudad = container.querySelector(
      'input[type="hidden"][name="ciudad"]',
    ) as HTMLInputElement;
    const hiddenDep = container.querySelector(
      'input[type="hidden"][name="departamento"]',
    ) as HTMLInputElement;
    const hiddenProv = container.querySelector(
      'input[type="hidden"][name="provincia"]',
    ) as HTMLInputElement;
    const hiddenDist = container.querySelector(
      'input[type="hidden"][name="distrito"]',
    ) as HTMLInputElement;

    expect(hiddenCiudad.value).toBe(
      formatUbigeoCiudad("Lima", "Lima", "Surco"),
    );
    expect(hiddenDep.value).toBe("Lima");
    expect(hiddenProv.value).toBe("Lima");
    expect(hiddenDist.value).toBe("Surco");

    const distSelect = screen.getByLabelText("DISTRITO");
    expect(distSelect).toHaveAttribute("id", "emp-ubigeo-distrito");
    expect(distSelect).toHaveAttribute("aria-invalid", "true");
    expect(distSelect).toHaveAttribute(
      "aria-describedby",
      "emp-ubigeo-distrito-error",
    );
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Selecciona un distrito válido.",
    );

    rerender(
      <UbigeoSelectGroup
        departamento="Lima"
        provincia="Lima"
        distrito=""
        disabled
        compact
        onChange={vi.fn()}
      />,
    );
    expect(screen.getByLabelText("DEPARTAMENTO")).toBeDisabled();
    expect(screen.getByLabelText("PROVINCIA")).toBeDisabled();
    expect(screen.getByLabelText("DISTRITO")).toBeDisabled();
    expect(
      container.querySelector('input[type="hidden"][name="ciudad"]'),
    ).toBeNull();
  });
});
