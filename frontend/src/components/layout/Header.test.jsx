import React from "react";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { CookiesProvider } from "react-cookie";
import Header from "./Header";
import { store } from "../../lib";

beforeAll(() => {
  window.matchMedia =
    window.matchMedia ||
    function () {
      return {
        matches: false,
        addListener: function () {},
        removeListener: function () {},
      };
    };
});

describe("Header Navigation", () => {
  beforeEach(() => {
    store.update((s) => {
      s.isLoggedIn = true;
      s.user = {
        id: 1,
        name: "Test User",
        role: "member_user",
        has_dashboard_access: true,
      };
      s.language = {
        active: "en",
        langs: { en: "English", de: "German" },
      };
    });
  });

  test("renders primary logged-in menu links in order: Survey, Download, Dashboard", () => {
    const { container } = render(
      <CookiesProvider>
        <MemoryRouter>
          <Header />
        </MemoryRouter>
      </CookiesProvider>
    );

    const navLinks = Array.from(
      container.querySelectorAll(".navigation a")
    ).map((a) => ({
      text: a.textContent,
      href: a.getAttribute("href"),
    }));

    expect(navLinks.slice(0, 3)).toEqual([
      { text: "Survey", href: "/survey" },
      { text: "Download", href: "/download" },
      { text: "Dashboard", href: "/dashboard" },
    ]);
    expect(screen.getByText("Survey")).toBeInTheDocument();
  });

  test("hides Dashboard link when member has_dashboard_access is false", () => {
    store.update((s) => {
      s.user = {
        id: 2,
        name: "Unmapped Member",
        role: "member_user",
        has_dashboard_access: false,
      };
    });

    render(
      <CookiesProvider>
        <MemoryRouter>
          <Header />
        </MemoryRouter>
      </CookiesProvider>
    );

    expect(screen.getByText("Survey")).toBeInTheDocument();
    expect(screen.queryByText("Dashboard")).not.toBeInTheDocument();
  });

  test("shows Dashboard link for secretariat_admin even when has_dashboard_access is false", () => {
    store.update((s) => {
      s.user = {
        id: 3,
        name: "Secretariat Admin",
        role: "secretariat_admin",
        has_dashboard_access: false,
      };
    });

    render(
      <CookiesProvider>
        <MemoryRouter>
          <Header />
        </MemoryRouter>
      </CookiesProvider>
    );

    expect(screen.getByText("Dashboard")).toBeInTheDocument();
  });
});
