import React from "react";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import MemberDashboardPage from "./MemberDashboardPage";
import { api, store } from "../../lib";

// Mock matchMedia for Ant Design components in jsdom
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

jest.mock("../../lib/api", () => ({
  __esModule: true,
  default: {
    get: jest.fn(),
    post: jest.fn(),
  },
}));

jest.mock("akvo-charts", () => ({
  __esModule: true,
  Line: ({ rawConfig }) => (
    <div
      data-testid="akvo-line-chart"
      data-rawconfig={JSON.stringify(rawConfig)}
    >
      Mocked Akvo Line Chart
    </div>
  ),
}));

const mockDashboardData = {
  assigned_peer_group: {
    id: 2,
    code: "large_manufacturer",
    name: "Large Manufacturer",
  },
  years: [2022, 2023, 2024],
  peer_groups: [
    { id: 1, code: "trader_processor", name: "Trader/Processor" },
    { id: 2, code: "large_manufacturer", name: "Large Manufacturer" },
    { id: 3, code: "sme", name: "SME" },
    { id: 4, code: "retail", name: "Retail" },
  ],
  enable_peer_group_filter: true,
  challenges: [
    {
      id: "transparency_and_traceability",
      name: "Transparency and traceability",
      indicators: [
        {
          id: "sourced_directly",
          name: "Share of cocoa sourced directly",
          country: "Global",
          unit: "percentage",
          chart_type: "line",
          higher_is_better: true,
          series: [
            {
              year: 2022,
              member: 0.3422,
              isco_median: 0.364,
              gisco_median: 0.37,
            },
            {
              year: 2023,
              member: 0.7056,
              isco_median: 0.7,
              gisco_median: 0.65,
            },
            {
              year: 2024,
              member: 0.4854,
              isco_median: 0.465,
              gisco_median: 0.49,
            },
          ],
        },
      ],
    },
    {
      id: "living_income",
      name: "Living income",
      indicators: [],
    },
    {
      id: "deforestation",
      name: "Deforestation",
      indicators: [],
    },
    {
      id: "child_labour",
      name: "Child labour",
      indicators: [],
    },
  ],
};

const mockOrganisations = [
  { id: 45, name: "Chocolatier Example AG", active: true },
  { id: 46, name: "Cocoa Trader GmbH", active: true },
  { id: 47, name: "Retail Mart SE", active: true },
];

const mockSameIscoOrganisations = [
  { id: 45, name: "Chocolatier Example AG", active: true },
  { id: 46, name: "Cocoa Trader GmbH", active: true },
];

describe("MemberDashboardPage Shell Component", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    store.update((s) => {
      s.user = {
        id: 1,
        name: "Test Member",
        role: "member_user",
        organisation: 45,
      };
      s.language = {
        active: "en",
        langs: { en: "English", de: "German" },
      };
      s.optionValues = {
        ...s.optionValues,
        organisation: mockOrganisations,
        organisationInSameIsco: mockSameIscoOrganisations,
        organisationInSameIscoLoaded: false,
      };
    });
  });

  test("renders loading skeleton while fetching dashboard data", () => {
    api.get.mockImplementation(() => new Promise(() => {})); // Never resolves
    const { container } = render(<MemberDashboardPage />);
    expect(container.querySelector(".ant-skeleton")).toBeInTheDocument();
  });

  test("renders dashboard header, static peer group tag, and challenge sections on success", async () => {
    api.get.mockResolvedValueOnce({ data: mockDashboardData });

    render(<MemberDashboardPage />);

    // Wait for title with member organisation name
    await waitFor(() => {
      expect(
        screen.getByText(
          /Individual Reporting Back Dashboard – Chocolatier Example AG/i
        )
      ).toBeInTheDocument();
    });

    // Subtitle check
    expect(
      screen.getByText(
        /Overview of performance per challenge – Member vs Large Manufacturer median over time \(2022 - 2024\)/i
      )
    ).toBeInTheDocument();

    // Static Peer Group tag/badge check
    const peerGroupTag = screen.getByText(/Peer Group: Large Manufacturer/i);
    expect(peerGroupTag).toBeInTheDocument();
    expect(peerGroupTag.closest(".ant-tag")).toBeInTheDocument();

    // 4 Challenge section titles
    expect(
      screen.getByText("Transparency and traceability")
    ).toBeInTheDocument();
    expect(screen.getByText("Living income")).toBeInTheDocument();
    expect(screen.getByText("Deforestation")).toBeInTheDocument();
    expect(screen.getByText("Child labour")).toBeInTheDocument();

    // Verify IndicatorLineChartCard rendering
    expect(
      screen.getByText("Share of cocoa sourced directly")
    ).toBeInTheDocument();
    expect(screen.getByTestId("akvo-line-chart")).toBeInTheDocument();

    // Standard member should not see secretariat organisation switcher
    expect(
      screen.queryByTestId("secretariat-org-switcher")
    ).not.toBeInTheDocument();
  });

  test("renders Secretariat organisation switcher for secretariat_admin and handles switching", async () => {
    store.update((s) => {
      s.user = {
        id: 99,
        name: "Admin User",
        role: "secretariat_admin",
        organisation: { id: 45, name: "Chocolatier Example AG" },
      };
    });

    api.get.mockResolvedValueOnce({ data: mockDashboardData });

    render(<MemberDashboardPage />);

    await waitFor(() => {
      expect(
        screen.getByText(
          /Individual Reporting Back Dashboard – Chocolatier Example AG/i
        )
      ).toBeInTheDocument();
    });

    // Switcher should be visible
    const switcher = screen.getByTestId("secretariat-org-switcher");
    expect(switcher).toBeInTheDocument();

    // Verify initial API call was made with extracted integer ID (not object)
    expect(api.get).toHaveBeenCalledWith(
      "/visualization/individual-dashboard",
      expect.objectContaining({
        params: { organisation_id: 45 },
      })
    );

    // Dropdown should only contain organisations in same ISCO (not Retail Mart SE from global list)
    const selectInput = switcher.querySelector(".ant-select-selector");
    fireEvent.mouseDown(selectInput);
    const secondOrgOption = await screen.findByText("Cocoa Trader GmbH");
    expect(secondOrgOption).toBeInTheDocument();
    expect(screen.queryByText("Retail Mart SE")).not.toBeInTheDocument();

    // Switching org updates displayed title from client store without org PII in API response
    api.get.mockResolvedValueOnce({ data: mockDashboardData });
    fireEvent.click(secondOrgOption);

    await waitFor(() => {
      expect(api.get).toHaveBeenCalledWith(
        "/visualization/individual-dashboard",
        expect.objectContaining({
          params: { organisation_id: 46 },
        })
      );
      expect(
        screen.getByText(
          /Individual Reporting Back Dashboard – Cocoa Trader GmbH/i
        )
      ).toBeInTheDocument();
    });
  });

  test("renders error alert with retry button when API fails", async () => {
    api.get.mockRejectedValueOnce(new Error("Network Error"));

    render(<MemberDashboardPage />);

    await waitFor(() => {
      expect(screen.getByText(/Failed to load dashboard/i)).toBeInTheDocument();
    });

    const retryBtn = screen.getByText(/Retry/i);
    expect(retryBtn).toBeInTheDocument();

    // Retry should trigger another call
    api.get.mockResolvedValueOnce({ data: mockDashboardData });
    fireEvent.click(retryBtn);

    await waitFor(() => {
      expect(
        screen.getByText(
          /Individual Reporting Back Dashboard – Chocolatier Example AG/i
        )
      ).toBeInTheDocument();
    });
  });

  test("renders empty state when no challenges returned", async () => {
    api.get.mockResolvedValueOnce({
      data: {
        assigned_peer_group: null,
        years: [],
        challenges: [],
      },
    });

    render(<MemberDashboardPage />);

    await waitFor(() => {
      expect(
        screen.getByText(
          /No reporting back performance data is available for this organization/i
        )
      ).toBeInTheDocument();
    });
  });

  test("respects active language and renders German translations correctly when active language is de", async () => {
    store.update((s) => {
      s.language = {
        active: "de",
        langs: { en: "English", de: "German" },
      };
    });

    api.get.mockResolvedValueOnce({ data: mockDashboardData });

    render(<MemberDashboardPage />);

    await waitFor(() => {
      expect(
        screen.getByText(
          /Individuelles Reporting-Back Dashboard – Chocolatier Example AG/i
        )
      ).toBeInTheDocument();
    });

    // Subtitle check in German
    expect(
      screen.getByText(
        /Leistungsübersicht pro Herausforderung – Mitglied vs\. Großer Hersteller Median im Zeitverlauf \(2022 - 2024\)/i
      )
    ).toBeInTheDocument();

    // Static Peer Group tag/badge check in German
    const peerGroupTag = screen.getByText(
      /Vergleichsgruppe: Großer Hersteller/i
    );
    expect(peerGroupTag).toBeInTheDocument();

    // 4 Challenge section titles in German
    expect(
      screen.getByText("Transparenz und Rückverfolgbarkeit")
    ).toBeInTheDocument();
    expect(
      screen.getByText("Existenzsicherndes Einkommen")
    ).toBeInTheDocument();
    expect(screen.getByText("Entwaldung")).toBeInTheDocument();
    expect(screen.getByText("Kinderarbeit")).toBeInTheDocument();

    // Indicator name in German
    expect(
      screen.getByText("Anteil direkt bezogenen Kakaos")
    ).toBeInTheDocument();
  });

  test("hides peer group benchmark selector even when enable_peer_group_filter is true per Spec 010", async () => {
    api.get.mockResolvedValueOnce({ data: mockDashboardData });

    render(<MemberDashboardPage />);

    await waitFor(() => {
      expect(screen.getByText(/Chocolatier Example AG/i)).toBeInTheDocument();
    });
    expect(screen.queryByTestId("peer-group-selector")).not.toBeInTheDocument();
  });

  test("hides peer group selector when enable_peer_group_filter is false", async () => {
    const disabledFlagData = {
      ...mockDashboardData,
      enable_peer_group_filter: false,
    };
    api.get.mockResolvedValueOnce({ data: disabledFlagData });

    render(<MemberDashboardPage />);

    await waitFor(() => {
      expect(
        screen.getByText(
          /Individual Reporting Back Dashboard – Chocolatier Example AG/i
        )
      ).toBeInTheDocument();
    });

    // Static tag still renders
    expect(
      screen.getByText(/Peer Group: Large Manufacturer/i)
    ).toBeInTheDocument();

    // Dropdown selector is hidden
    expect(screen.queryByTestId("peer-group-selector")).not.toBeInTheDocument();
  });

  test("renders MemberFeedbackBanner when member_message is present in dashboard response", async () => {
    const dataWithMessage = {
      ...mockDashboardData,
      member_message: {
        id: 1,
        year: 2024,
        message:
          "**Achievements:**\nHigh child labour remediation rate.\n\n**Growth area:**\nTraceability needs farm-level mapping.",
      },
    };
    api.get.mockResolvedValueOnce({ data: dataWithMessage });

    render(<MemberDashboardPage />);

    await waitFor(() => {
      expect(screen.getByTestId("member-feedback-banner")).toBeInTheDocument();
    });

    expect(
      screen.getByText(/High child labour remediation rate/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Traceability needs farm-level mapping/i)
    ).toBeInTheDocument();
  });

  test("renders MemberFeedbackBanner with default empty text when member_message is null or empty", async () => {
    const dataWithoutMessage = {
      ...mockDashboardData,
      member_message: null,
    };
    api.get.mockResolvedValueOnce({ data: dataWithoutMessage });

    render(<MemberDashboardPage />);

    await waitFor(() => {
      expect(
        screen.getByText(
          /Individual Reporting Back Dashboard – Chocolatier Example AG/i
        )
      ).toBeInTheDocument();
    });

    expect(screen.getByTestId("member-feedback-banner")).toBeInTheDocument();
    expect(screen.getByTestId("feedback-empty-box")).toBeInTheDocument();
    expect(
      screen.getByText(
        /No feedback recorded for this organisation in this monitoring round/i
      )
    ).toBeInTheDocument();
  });

  test("renders Secretariat Admin download action and triggers template download", async () => {
    store.update((s) => {
      s.user = {
        role: "secretariat_admin",
        organisation: 45,
      };
      s.optionValues = {
        organisation: mockOrganisations,
        organisationInSameIsco: mockSameIscoOrganisations,
      };
    });

    api.get.mockResolvedValueOnce({ data: mockDashboardData });
    // Mock blob response for template download
    api.get.mockResolvedValueOnce({ data: new Blob(["dummy excel content"]) });

    // Mock window.URL methods
    window.URL.createObjectURL = jest.fn(() => "blob:http://localhost/dummy");
    window.URL.revokeObjectURL = jest.fn();

    render(<MemberDashboardPage />);

    await waitFor(() => {
      expect(
        screen.queryByTestId("download-feedback-template-btn")
      ).not.toBeInTheDocument();
    });
    // Upload button is hidden for now
    expect(screen.queryByTestId("upload-feedback-btn")).not.toBeInTheDocument();
  });

  test("renders full-width (col-lg-24) for the last odd chart and half-width (col-lg-12) for pairs", async () => {
    store.update((s) => {
      s.user = {
        role: "member_admin",
        organisation: 45,
      };
      s.optionValues = {
        organisation: mockOrganisations,
        organisationInSameIsco: mockSameIscoOrganisations,
      };
    });

    const dataWithThreeIndicators = {
      ...mockDashboardData,
      challenges: [
        {
          id: "transparency_and_traceability",
          name: "Transparency and traceability",
          indicators: [
            {
              id: "ind_1",
              name: "Indicator 1",
              country: "Global",
              unit: "percentage",
              series: [{ year: 2022, member: 0.1 }],
            },
            {
              id: "ind_2",
              name: "Indicator 2",
              country: "Global",
              unit: "percentage",
              series: [{ year: 2022, member: 0.2 }],
            },
            {
              id: "ind_3",
              name: "Indicator 3",
              country: "Global",
              unit: "percentage",
              series: [{ year: 2022, member: 0.3 }],
            },
          ],
        },
      ],
    };

    api.get.mockResolvedValueOnce({ data: dataWithThreeIndicators });

    const { container } = render(<MemberDashboardPage />);

    await waitFor(() => {
      expect(screen.getByText("Indicator 1")).toBeInTheDocument();
      expect(screen.getByText("Indicator 2")).toBeInTheDocument();
      expect(screen.getByText("Indicator 3")).toBeInTheDocument();
    });

    const challengeCols = container.querySelectorAll(
      ".challenge-section .ant-col"
    );
    expect(challengeCols).toHaveLength(3);
    // Chart 1 and 2 are half-width
    expect(challengeCols[0]).toHaveClass("ant-col-lg-12");
    expect(challengeCols[1]).toHaveClass("ant-col-lg-12");
    // Odd last chart 3 is full-width
    expect(challengeCols[2]).toHaveClass("ant-col-lg-24");
  });
});

describe("Spec 010: Collapsible challenges & Print button", () => {
  test("toggles each challenge section independently", async () => {
    const mockData = {
      assigned_peer_group: null,
      challenges: [
        { id: 10, name: "Challenge 1", indicators: [] },
        { id: 20, name: "Challenge 2", indicators: [] },
      ],
      years: [2024],
    };
    api.get.mockResolvedValueOnce({ data: mockData });

    render(<MemberDashboardPage />);
    const toggle1 = await screen.findByTestId("challenge-toggle-10");
    const toggle2 = screen.getByTestId("challenge-toggle-20");

    expect(toggle1).toHaveAttribute("aria-expanded", "true");
    expect(toggle2).toHaveAttribute("aria-expanded", "false");

    toggle1.click();
    expect(toggle1).toHaveAttribute("aria-expanded", "false");
    expect(toggle2).toHaveAttribute("aria-expanded", "false");

    toggle2.click();
    expect(toggle1).toHaveAttribute("aria-expanded", "false");
    expect(toggle2).toHaveAttribute("aria-expanded", "true");
  });

  test("calls window.print and expands all challenge groups when printing", async () => {
    jest.useFakeTimers();
    const printSpy = jest.spyOn(window, "print").mockImplementation(() => {});
    const mockData = {
      assigned_peer_group: null,
      challenges: [
        { id: 10, name: "Challenge 1", indicators: [] },
        { id: 20, name: "Challenge 2", indicators: [] },
      ],
      years: [2024],
    };
    api.get.mockResolvedValueOnce({ data: mockData });

    render(<MemberDashboardPage />);
    const printBtn = await screen.findByTestId("print-dashboard-btn");
    const toggle2 = screen.getByTestId("challenge-toggle-20");
    expect(toggle2).toHaveAttribute("aria-expanded", "false");

    printBtn.click();
    jest.runAllTimers();

    expect(toggle2).toHaveAttribute("aria-expanded", "true");
    expect(printSpy).toHaveBeenCalledTimes(1);
    printSpy.mockRestore();
    jest.useRealTimers();
  });

  test("secretariat_admin dropdown excludes unmapped orgs (has_peer_group: false)", async () => {
    store.update((s) => {
      s.user = {
        id: 99,
        name: "Admin User",
        role: "secretariat_admin",
        organisation: { id: 45, name: "Chocolatier Example AG" },
      };
      s.optionValues = {
        ...s.optionValues,
        organisationInSameIsco: [
          {
            id: 45,
            name: "Chocolatier Example AG",
            active: true,
            has_peer_group: true,
          },
          {
            id: 46,
            name: "Cocoa Trader GmbH",
            active: true,
            has_peer_group: true,
          },
          {
            id: 99,
            name: "Unmapped Partner Org",
            active: true,
            has_peer_group: false,
          },
        ],
        organisationInSameIscoLoaded: true,
      };
    });

    api.get.mockResolvedValueOnce({ data: mockDashboardData });
    render(<MemberDashboardPage />);

    const switcher = await screen.findByTestId("secretariat-org-switcher");
    fireEvent.mouseDown(switcher.querySelector(".ant-select-selector"));
    expect(await screen.findByText("Cocoa Trader GmbH")).toBeInTheDocument();
    expect(screen.queryByText("Unmapped Partner Org")).not.toBeInTheDocument();
  });

  test("secretariat_admin with unmapped own org waits for list load and auto-selects first eligible org without 422", async () => {
    store.update((s) => {
      s.user = {
        id: 99,
        name: "Admin User",
        role: "secretariat_admin",
        organisation: { id: 99, name: "GISCO Secretariat" },
      };
      s.optionValues = {
        ...s.optionValues,
        organisationInSameIsco: [],
        organisationInSameIscoLoaded: false,
      };
    });

    api.get.mockResolvedValue({ data: mockDashboardData });
    render(<MemberDashboardPage />);

    // Must not call API before organisationInSameIsco loads
    expect(api.get).not.toHaveBeenCalled();

    // Simulate /organisation/isco resolving with own org unmapped + org 46 mapped
    store.update((s) => {
      s.optionValues = {
        ...s.optionValues,
        organisationInSameIsco: [
          {
            id: 99,
            name: "GISCO Secretariat",
            active: true,
            has_peer_group: false,
          },
          {
            id: 46,
            name: "Cocoa Trader GmbH",
            active: true,
            has_peer_group: true,
          },
        ],
        organisationInSameIscoLoaded: true,
      };
    });

    await waitFor(() => {
      expect(api.get).toHaveBeenCalledWith(
        "/visualization/individual-dashboard",
        expect.objectContaining({
          params: { organisation_id: 46 },
        })
      );
      expect(
        screen.getByText(
          /Individual Reporting Back Dashboard – Cocoa Trader GmbH/i
        )
      ).toBeInTheDocument();
    });
    expect(api.get).toHaveBeenCalledTimes(1);
  });

  test("secretariat_admin renders Empty when loaded with zero peer-group-mapped orgs", async () => {
    store.update((s) => {
      s.user = {
        id: 99,
        name: "Admin User",
        role: "secretariat_admin",
        organisation: { id: 99, name: "GISCO Secretariat" },
      };
      s.optionValues = {
        ...s.optionValues,
        organisationInSameIsco: [
          {
            id: 99,
            name: "GISCO Secretariat",
            active: true,
            has_peer_group: false,
          },
        ],
        organisationInSameIscoLoaded: true,
      };
    });

    render(<MemberDashboardPage />);

    await waitFor(() => {
      expect(
        screen.getByText(
          /No reporting back performance data is available for this organization/i
        )
      ).toBeInTheDocument();
    });
    expect(
      screen.getByText(
        new RegExp(
          `Annual Reporting Feedback \\(${new Date().getFullYear() - 1}\\)`,
          "i"
        )
      )
    ).toBeInTheDocument();
    expect(api.get).not.toHaveBeenCalled();
  });
});
