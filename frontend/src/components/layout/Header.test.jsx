import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { Cookies, CookiesProvider } from "react-cookie";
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

  test("resets user and organisationInSameIscoLoaded store state on logout", async () => {
    const cookies = new Cookies();
    cookies.set("AUTH_TOKEN", "test-token", { path: "/" });
    store.update((s) => {
      s.optionValues = {
        ...s.optionValues,
        organisationInSameIsco: [{ id: 1, name: "Org A", active: true }],
        organisationInSameIscoLoaded: true,
      };
    });

    const { container } = render(
      <CookiesProvider cookies={cookies}>
        <MemoryRouter>
          <Header />
        </MemoryRouter>
      </CookiesProvider>
    );

    const dropdownTrigger = container.querySelector(".ant-dropdown-link");
    fireEvent.mouseEnter(dropdownTrigger);
    const logoutItem = await screen.findByText("Logout");
    fireEvent.click(logoutItem.closest("a") || logoutItem);

    const nextState = store.getRawState();
    expect(nextState.isLoggedIn).toBe(false);
    expect(nextState.user).toBeNull();
    expect(nextState.optionValues.organisationInSameIsco).toEqual([]);
    expect(nextState.optionValues.organisationInSameIscoLoaded).toBe(false);
  });
});
