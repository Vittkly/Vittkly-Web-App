import React from "react";
import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { CompanyAvatar } from "../CompanyAvatar";

describe("CompanyAvatar", () => {
  it("renderiza iniciales seguras cuando no hay imágenes configuradas", () => {
    const { rerender } = render(
      <CompanyAvatar name="Vitta Kleanly" ariaHidden={false} />,
    );
    expect(screen.getByText("VK")).toBeInTheDocument();

    rerender(<CompanyAvatar name="   " ariaHidden={false} />);
    expect(screen.getByText("EM")).toBeInTheDocument();
  });

  it("prioriza menuIconUrl (object-cover) sobre logoUrl (object-contain) y cae al logo e iniciales si fallan", () => {
    render(
      <CompanyAvatar
        name="Vitta Norte"
        menuIconUrl="https://cdn.example.com/icon.png"
        logoUrl="https://cdn.example.com/logo.png"
        ariaHidden={false}
      />,
    );

    const iconImg = screen.getByRole("img", { name: "Vitta Norte" });
    expect(iconImg).toHaveAttribute("src", "https://cdn.example.com/icon.png");
    expect(iconImg.className).toContain("object-cover");

    fireEvent.error(iconImg);
    const logoImg = screen.getByRole("img", { name: "Vitta Norte" });
    expect(logoImg).toHaveAttribute("src", "https://cdn.example.com/logo.png");
    expect(logoImg.className).toContain("object-contain");

    fireEvent.error(logoImg);
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(screen.getByText("VN")).toBeInTheDocument();
  });

  it("aplica brandColor solo cuando es un hex válido de 6 dígitos", () => {
    const { container, rerender } = render(
      <CompanyAvatar name="Vitta" brandColor="#22C4F0" />,
    );
    const el = container.firstChild as HTMLElement;
    expect(el.style.borderColor).toBe("rgb(34, 196, 240)");

    rerender(<CompanyAvatar name="Vitta" brandColor="javascript:alert(1)" />);
    expect((container.firstChild as HTMLElement).style.borderColor).toBe("");
  });
});
