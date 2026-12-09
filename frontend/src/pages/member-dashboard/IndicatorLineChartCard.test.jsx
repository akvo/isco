import React from "react";
import { render, screen, fireEvent, act } from "@testing-library/react";
import IndicatorLineChartCard, {
  formatChartTooltip,
} from "./IndicatorLineChartCard";
import { store } from "../../lib";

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

// Mock antd-table-saveas-excel to verify XLSX export behavior
const mockExcelSaveAs = jest.fn();
const mockExcelAddDataSource = jest.fn(() => ({ saveAs: mockExcelSaveAs }));
const mockExcelAddColumns = jest.fn(() => ({
  addDataSource: mockExcelAddDataSource,
}));
const mockExcelAddSheet = jest.fn(() => ({
  addColumns: mockExcelAddColumns,
}));

jest.mock("antd-table-saveas-excel", () => ({
  Excel: jest.fn(() => ({
    addSheet: mockExcelAddSheet,
  })),
}));

// Mock akvo-charts Line component to inspect rawConfig in tests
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

const mockIndicatorPercentage = {
  id: "sourced_directly",
  name: "Share of cocoa sourced directly",
  country: "Global",
  unit: "percentage",
  chart_type: "line",
  higher_is_better: true,
  series: [
    { year: 2022, member: 0.3422, isco_median: 0.364, gisco_median: 0.37 },
    { year: 2023, member: 0.7056, isco_median: 0.7, gisco_median: 0.65 },
    { year: 2024, member: 0.4854, isco_median: 0.465, gisco_median: 0.49 },
  ],
};

const mockIndicatorWithMissingDataAndInvertedPolarity = {
  id: "child_labour_identified",
  name: "Share of cases of child labour identified among children covered",
  country: "West Africa",
  unit: "ratio",
  chart_type: "line",
  higher_is_better: false,
  series: [
    { year: 2022, member: null, isco_median: 0.052, gisco_median: 0.048 },
    { year: 2023, member: 0.038, isco_median: 0.044, gisco_median: 0.041 },
    { year: 2024, member: 0.025, isco_median: 0.039, gisco_median: 0.035 },
  ],
};

describe("IndicatorLineChartCard Component (TASK-06)", () => {
  beforeEach(() => {
    store.update((s) => {
      s.language = {
        active: "en",
        langs: { en: "English", de: "German" },
      };
    });
  });

  test("renders card header with indicator name, country scope, and unit tag", () => {
    render(
      <IndicatorLineChartCard
        indicator={mockIndicatorPercentage}
        peerGroupName="Large Manufacturer"
      />
    );

    expect(
      screen.getByText("Share of cocoa sourced directly")
    ).toBeInTheDocument();
    expect(screen.getByText("Global")).toBeInTheDocument();
    expect(screen.getByText("Percentage")).toBeInTheDocument();
  });

  test("normalizes API series data into ECharts rawConfig with 3 distinct curves (UAC-06.1, TAC-06.1, TAC-06.2)", () => {
    render(
      <IndicatorLineChartCard
        indicator={mockIndicatorPercentage}
        peerGroupName="Large Manufacturer"
      />
    );

    const chartElem = screen.getByTestId("akvo-line-chart");
    expect(chartElem).toBeInTheDocument();

    const rawConfig = JSON.parse(chartElem.getAttribute("data-rawconfig"));

    // Check xAxis years
    expect(rawConfig.xAxis.data).toEqual(["2022", "2023", "2024"]);

    // Check legend order: Member, GISCO, ISCO
    expect(rawConfig.legend.data).toEqual([
      "Member",
      "GISCO Peer Median",
      "ISCO Peer Median",
    ]);

    // Check 3 series curves
    expect(rawConfig.series).toHaveLength(3);

    // 1. Member curve: Solid cacao (#673016), 3px width, circle symbol
    const memberSeries = rawConfig.series[0];
    expect(memberSeries.name).toBe("Member");
    expect(memberSeries.type).toBe("line");
    expect(memberSeries.itemStyle.color).toBe("#673016");
    expect(memberSeries.lineStyle.width).toBe(3);
    expect(memberSeries.lineStyle.type).toBe("solid");
    expect(memberSeries.symbol).toBe("circle");
    expect(memberSeries.symbolSize).toBe(8);
    expect(memberSeries.connectNulls).toBe(false);
    expect(memberSeries.data).toEqual([34.2, 70.6, 48.5]);

    // 2. GISCO Peer Median curve: Dotted amber (#f59e0b), 2px width, triangle symbol
    const giscoSeries = rawConfig.series[1];
    expect(giscoSeries.name).toBe("GISCO Peer Median");
    expect(giscoSeries.type).toBe("line");
    expect(giscoSeries.itemStyle.color).toBe("#f59e0b");
    expect(giscoSeries.lineStyle.width).toBe(2);
    expect(giscoSeries.lineStyle.type).toBe("dotted");
    expect(giscoSeries.symbol).toBe("triangle");
    expect(giscoSeries.symbolSize).toBe(6);
    expect(giscoSeries.connectNulls).toBe(false);
    expect(giscoSeries.data).toEqual([37.0, 65.0, 49.0]);

    // 3. ISCO Peer Median curve: Dashed sky blue (#0284c7), 2px width, rect symbol
    const iscoSeries = rawConfig.series[2];
    expect(iscoSeries.name).toBe("ISCO Peer Median");
    expect(rawConfig.toolbox.show).toBe(true);
    expect(rawConfig.toolbox.feature.saveAsImage).toEqual({
      show: true,
      name: "sourced_directly_large_manufacturer",
    });
    expect(rawConfig.toolbox.feature.dataView).toBeUndefined();
    expect(rawConfig.toolbox.feature.myDownloadCsv).toBeUndefined();
    expect(iscoSeries.type).toBe("line");
    expect(iscoSeries.itemStyle.color).toBe("#0284c7");
    expect(iscoSeries.lineStyle.width).toBe(2);
    expect(iscoSeries.lineStyle.type).toBe("dashed");
    expect(iscoSeries.symbol).toBe("rect");
    expect(iscoSeries.symbolSize).toBe(6);
    expect(iscoSeries.connectNulls).toBe(false);
    expect(iscoSeries.data).toEqual([36.4, 70.0, 46.5]);
  });

  test("handles missing survey years as disconnected null gaps without breaking (UAC-06.3, TAC-06.4)", () => {
    render(
      <IndicatorLineChartCard
        indicator={mockIndicatorWithMissingDataAndInvertedPolarity}
        peerGroupName="Large Manufacturer"
      />
    );

    const chartElem = screen.getByTestId("akvo-line-chart");
    const rawConfig = JSON.parse(chartElem.getAttribute("data-rawconfig"));

    // 2022 member value was null, should remain null in series data (not 0)
    expect(rawConfig.series[0].data[0]).toBeNull();
    expect(rawConfig.series[0].connectNulls).toBe(false);
  });

  test("displays polarity indicator for indicators where lower is better (UAC-06.4)", () => {
    render(
      <IndicatorLineChartCard
        indicator={mockIndicatorWithMissingDataAndInvertedPolarity}
        peerGroupName="Large Manufacturer"
      />
    );

    // Polarity cue for child labour identification
    const polarityTag = screen.getByText(/Lower is better/i);
    expect(polarityTag).toBeInTheDocument();
    expect(polarityTag.closest(".polarity-badge-lower")).toBeInTheDocument();
  });

  test("renders accompanying compact data grid in Year, Member, GISCO, ISCO order and Percentage badge for ratio unit", () => {
    const { container } = render(
      <IndicatorLineChartCard
        indicator={mockIndicatorWithMissingDataAndInvertedPolarity}
        peerGroupName="Large Manufacturer"
      />
    );

    // Ratio unit should display Percentage badge instead of Ratio
    expect(screen.getByText("Percentage")).toBeInTheDocument();
    expect(screen.queryByText("Ratio")).not.toBeInTheDocument();

    // Table Column Headers in exact order: Year, Member, GISCO, ISCO
    const headers = Array.from(container.querySelectorAll("thead th"))
      .map((th) => th.textContent)
      .filter(Boolean);
    expect(headers).toEqual([
      "Year",
      "Member",
      "GISCO Peer Median",
      "ISCO Peer Median",
    ]);

    // Row 2022: Member is null -> N/A
    expect(screen.getByText("2022")).toBeInTheDocument();
    expect(screen.getByText("N/A")).toBeInTheDocument();
    expect(screen.getByText("5.2%")).toBeInTheDocument();
    expect(screen.getByText("4.8%")).toBeInTheDocument();

    // Row 2023: Member is 0.038 -> 3.8%
    expect(screen.getByText("2023")).toBeInTheDocument();
    expect(screen.getByText("3.8%")).toBeInTheDocument();
    expect(screen.getByText("4.4%")).toBeInTheDocument();
    expect(screen.getByText("4.1%")).toBeInTheDocument();
  });

  test("renders compact Download XLSX icon button in the table header and hides it when hideToolbox is true", () => {
    jest.clearAllMocks();
    const { Excel } = require("antd-table-saveas-excel");
    Excel.mockImplementation(() => ({
      addSheet: mockExcelAddSheet,
    }));
    mockExcelAddSheet.mockImplementation(() => ({
      addColumns: mockExcelAddColumns,
    }));
    mockExcelAddColumns.mockImplementation(() => ({
      addDataSource: mockExcelAddDataSource,
    }));
    mockExcelAddDataSource.mockImplementation(() => ({
      saveAs: mockExcelSaveAs,
    }));

    const { container, rerender } = render(
      <IndicatorLineChartCard
        indicator={mockIndicatorPercentage}
        peerGroupName="Large Manufacturer"
      />
    );

    const downloadBtn = screen.getByTestId("download-xlsx-btn");
    expect(downloadBtn).toBeInTheDocument();
    expect(downloadBtn.closest("thead")).not.toBeNull();
    expect(container.querySelector(".download-xlsx-btn")).toBeInTheDocument();

    fireEvent.click(downloadBtn);
    expect(mockExcelAddSheet).toHaveBeenCalledWith("data");
    expect(mockExcelAddColumns).toHaveBeenCalledWith([
      { title: "Year", dataIndex: "year" },
      { title: "Member", dataIndex: "member" },
      { title: "GISCO Peer Median", dataIndex: "gisco" },
      { title: "ISCO Peer Median", dataIndex: "isco" },
    ]);
    expect(mockExcelAddDataSource).toHaveBeenCalledWith([
      { year: "2022", member: 34.2, gisco: 37, isco: 36.4 },
      { year: "2023", member: 70.6, gisco: 65, isco: 70 },
      { year: "2024", member: 48.5, gisco: 49, isco: 46.5 },
    ]);
    expect(mockExcelSaveAs).toHaveBeenCalledWith(
      "sourced_directly_large_manufacturer.xlsx"
    );

    rerender(
      <IndicatorLineChartCard
        indicator={mockIndicatorPercentage}
        peerGroupName="Large Manufacturer"
        hideToolbox
      />
    );
    expect(screen.queryByTestId("download-xlsx-btn")).not.toBeInTheDocument();
  });

  test("renders localized German translations when language is de", () => {
    store.update((s) => {
      s.language = {
        active: "de",
        langs: { en: "English", de: "German" },
      };
    });

    render(
      <IndicatorLineChartCard
        indicator={mockIndicatorWithMissingDataAndInvertedPolarity}
        peerGroupName="Large Manufacturer"
      />
    );

    // German Table Column Headers
    expect(screen.getByText("Jahr")).toBeInTheDocument();
    expect(screen.getByText("Mitglied")).toBeInTheDocument();
    expect(screen.getByText("ISCO Peer Median")).toBeInTheDocument();
    expect(screen.getByText("GISCO Peer Median")).toBeInTheDocument();

    // German Polarity Cue
    expect(screen.getByText(/Niedrigerer Wert = Besser/i)).toBeInTheDocument();

    // German Missing Value
    expect(screen.getByText("k.A.")).toBeInTheDocument();
  });

  test("handles non-numeric strings in series data gracefully (fallback to N/A)", () => {
    const indicatorWithInvalidValues = {
      id: "test_invalid_series",
      name: "Indicator with Invalid Numbers",
      country: "Global",
      unit: "percentage",
      chart_type: "line",
      higher_is_better: true,
      series: [
        {
          year: 2022,
          member: "not_a_number",
          isco_median: null,
          gisco_median: "NaN",
        },
      ],
    };

    render(
      <IndicatorLineChartCard
        indicator={indicatorWithInvalidValues}
        peerGroupName="Trader / Processor"
      />
    );

    // Should display table with N/A for invalid values rather than crashing
    expect(screen.getByText("2022")).toBeInTheDocument();
    const naElements = screen.getAllByText("N/A");
    expect(naElements.length).toBeGreaterThanOrEqual(3);
  });

  test("handles indicator without unit tag and null indicator prop gracefully", () => {
    const indicatorWithoutUnit = {
      id: "test_no_unit",
      name: "Indicator without Unit",
      country: "Global",
      unit: null,
      chart_type: "line",
      higher_is_better: true,
      series: [
        { year: 2022, member: 50.0, isco_median: 45.0, gisco_median: 40.0 },
      ],
    };

    const { rerender } = render(
      <IndicatorLineChartCard
        indicator={indicatorWithoutUnit}
        peerGroupName="Trader / Processor"
      />
    );

    expect(screen.getByText("Indicator without Unit")).toBeInTheDocument();

    // Preserves non-percentage custom unit fallback instead of overriding to Percentage
    rerender(
      <IndicatorLineChartCard
        indicator={{ ...indicatorWithoutUnit, unit: "tonnes" }}
        peerGroupName="Trader / Processor"
      />
    );
    expect(screen.getByText("tonnes")).toBeInTheDocument();

    // Rerender with null indicator
    rerender(
      <IndicatorLineChartCard indicator={null} peerGroupName="Trader" />
    );
    // Should not throw or crash
  });

  test("configures ECharts tooltip and series connectNulls in rawConfig", () => {
    render(
      <IndicatorLineChartCard
        indicator={mockIndicatorPercentage}
        peerGroupName="Large Manufacturer"
      />
    );

    const chartElem = screen.getByTestId("akvo-line-chart");
    const rawConfig = JSON.parse(
      chartElem.getAttribute("data-rawConfig") ||
        chartElem.getAttribute("data-rawconfig")
    );

    expect(rawConfig.tooltip.trigger).toBe("axis");
    expect(rawConfig.tooltip.confine).toBe(true);
    expect(rawConfig.series).toHaveLength(3);
    expect(rawConfig.series[0].connectNulls).toBe(false);
  });

  test("formats chart hover tooltip with normalized questionMetadata lookup, i18n label, XSS escaping, and omits section when empty", () => {
    const questionMetadata = {
      840: {
        name: "Direct farm <script>coordinates</script>",
        translations: [{ language: "de", name: "Direkte Farm-Koordinaten" }],
      },
      841: {
        name: "Farm polygon share",
        translations: [{ language: "de", name: "Anteil mit Polygonen" }],
      },
    };

    const seriesWithComments = [
      {
        year: 2022,
        member: 0.342,
        gisco_median: 0.37,
        isco_median: 0.364,
        comments: [
          {
            question_id: 840,
            comments: [
              "Verified cooperative list",
              'Includes <script>alert("xss")</script> notes',
            ],
          },
          {
            question_id: 841,
            comments: ["Audited against EUDR requirements"],
          },
        ],
      },
      {
        year: 2023,
        member: 0.5,
        gisco_median: 0.45,
        isco_median: 0.4,
        comments: null,
      },
    ];

    const params2022 = [
      {
        axisValueLabel: "2022",
        dataIndex: 0,
        marker: "<span/>",
        seriesName: "Member",
        value: 34.2,
      },
      {
        axisValueLabel: "2022",
        dataIndex: 0,
        marker: "<span/>",
        seriesName: "GISCO Peer Median",
        value: null,
      },
    ];

    const htmlWithComments = formatChartTooltip(
      params2022,
      seriesWithComments,
      "N/A",
      "Comments",
      "en",
      questionMetadata
    );
    expect(htmlWithComments).toContain("2022");
    expect(htmlWithComments).toContain("34.2%");
    expect(htmlWithComments).toContain("N/A");
    expect(htmlWithComments).toContain("Comments");
    expect(htmlWithComments).toContain(
      "Direct farm &lt;script&gt;coordinates&lt;/script&gt;"
    );
    expect(htmlWithComments).toContain("Farm polygon share");
    expect(htmlWithComments).toContain("Verified cooperative list");
    expect(htmlWithComments).toContain(
      "Includes &lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt; notes"
    );
    expect(htmlWithComments).toContain("Audited against EUDR requirements");
    expect(htmlWithComments).not.toContain("<script>");

    const htmlGerman = formatChartTooltip(
      params2022,
      seriesWithComments,
      "k.A.",
      "Kommentare",
      "de",
      questionMetadata
    );
    expect(htmlGerman).toContain("Kommentare");
    expect(htmlGerman).toContain("Direkte Farm-Koordinaten");
    expect(htmlGerman).toContain("Anteil mit Polygonen");

    const params2023 = [
      {
        axisValueLabel: "2023",
        dataIndex: 1,
        marker: "<span/>",
        seriesName: "Member",
        value: 50,
      },
    ];
    const htmlWithoutComments = formatChartTooltip(
      params2023,
      seriesWithComments,
      "N/A",
      "Comments",
      "en",
      questionMetadata
    );
    expect(htmlWithoutComments).toContain("50%");
    expect(htmlWithoutComments).not.toContain("Comments");
  });

  test("preserves small percentage values (<= 1%) in 0-100 percentage series and scales ratios > 1.0", () => {
    const smallPercentIndicator = {
      id: "small_pct",
      name: "Small Percentage Indicator",
      country: "Global",
      unit: "percentage",
      chart_type: "line",
      higher_is_better: true,
      series: [
        { year: 2022, member: 0.5, isco_median: 45.0, gisco_median: 40.0 },
        { year: 2023, member: 1, isco_median: 46.0, gisco_median: 41.0 },
      ],
    };

    const { rerender } = render(
      <IndicatorLineChartCard
        indicator={smallPercentIndicator}
        peerGroupName="Large Manufacturer"
      />
    );

    const chartElem = screen.getByTestId("akvo-line-chart");
    const rawConfigPct = JSON.parse(chartElem.getAttribute("data-rawconfig"));
    expect(rawConfigPct.series[0].data).toEqual([0.5, 1]);
    expect(screen.getByText("0.5%")).toBeInTheDocument();
    expect(screen.getByText("1.0%")).toBeInTheDocument();

    const ratioAboveOne = {
      id: "ratio_above_one",
      name: "Ratio Above One Indicator",
      country: "Global",
      unit: "ratio",
      chart_type: "line",
      higher_is_better: true,
      series: [
        { year: 2024, member: 1.05, isco_median: 0.9, gisco_median: 0.85 },
      ],
    };

    rerender(
      <IndicatorLineChartCard
        indicator={ratioAboveOne}
        peerGroupName="Large Manufacturer"
      />
    );

    const rawConfigRatio = JSON.parse(
      screen.getByTestId("akvo-line-chart").getAttribute("data-rawconfig")
    );
    expect(rawConfigRatio.series[0].data).toEqual([105]);
    expect(screen.getByText("105.0%")).toBeInTheDocument();
  });

  test("adapts legend and table headers to peerAggregation prop (mean, max)", () => {
    const { rerender } = render(
      <IndicatorLineChartCard
        indicator={mockIndicatorPercentage}
        peerGroupName="Large Manufacturer"
        peerAggregation="mean"
      />
    );

    const meanConfig = JSON.parse(
      screen.getByTestId("akvo-line-chart").getAttribute("data-rawconfig")
    );
    expect(meanConfig.series[1].name).toBe("GISCO Peer Average");
    expect(meanConfig.series[2].name).toBe("ISCO Peer Average");
    expect(screen.getByText("ISCO Peer Average")).toBeInTheDocument();
    expect(screen.getByText("GISCO Peer Average")).toBeInTheDocument();

    rerender(
      <IndicatorLineChartCard
        indicator={mockIndicatorPercentage}
        peerGroupName="Large Manufacturer"
        peerAggregation="max"
      />
    );

    const maxConfig = JSON.parse(
      screen.getByTestId("akvo-line-chart").getAttribute("data-rawconfig")
    );
    expect(maxConfig.series[1].name).toBe("GISCO Peer Max");
    expect(maxConfig.series[2].name).toBe("ISCO Peer Max");
    expect(screen.getByText("ISCO Peer Max")).toBeInTheDocument();
    expect(screen.getByText("GISCO Peer Max")).toBeInTheDocument();
  });

  describe("Indicator Info Tooltips & Multilingual Support (MD-09 / TASK-07)", () => {
    const indicatorWithTooltips = {
      ...mockIndicatorPercentage,
      description:
        "Direct sourcing measures purchases from farmer cooperatives.",
      translations: [
        {
          language: "de",
          description:
            "Direktbezug misst Einkäufe bei bäuerlichen Genossenschaften.",
        },
      ],
    };

    test("renders accessible (i) info button in card header", () => {
      render(
        <IndicatorLineChartCard
          indicator={indicatorWithTooltips}
          peerGroupName="Trader / Processor"
        />
      );

      const infoBtn = screen.getByRole("button", {
        name: /about share of cocoa sourced directly/i,
      });
      expect(infoBtn).toBeInTheDocument();
      expect(infoBtn).toHaveClass("chart-info-btn");
    });

    test("displays English description on hover when language is English", async () => {
      act(() => {
        store.update((s) => {
          s.language = { active: "en" };
        });
      });

      render(
        <IndicatorLineChartCard
          indicator={indicatorWithTooltips}
          peerGroupName="Trader / Processor"
        />
      );

      const infoBtn = screen.getByRole("button", {
        name: /about share of cocoa sourced directly/i,
      });

      fireEvent.mouseOver(infoBtn);
      expect(
        await screen.findByText(
          "Direct sourcing measures purchases from farmer cooperatives."
        )
      ).toBeInTheDocument();
    });

    test("displays German translated description when language is German", async () => {
      act(() => {
        store.update((s) => {
          s.language = { active: "de" };
        });
      });

      render(
        <IndicatorLineChartCard
          indicator={indicatorWithTooltips}
          peerGroupName="Trader / Processor"
        />
      );

      const infoBtn = screen.getByRole("button", {
        name: /about/i,
      });

      fireEvent.mouseOver(infoBtn);
      expect(
        await screen.findByText(
          "Direktbezug misst Einkäufe bei bäuerlichen Genossenschaften."
        )
      ).toBeInTheDocument();
    });

    test("falls back to default description or Lorem Ipsum when active translation is missing", async () => {
      act(() => {
        store.update((s) => {
          s.language = { active: "fr" };
        });
      });

      const indicatorWithoutFrench = {
        ...mockIndicatorPercentage,
        description: "Fallback English description",
        translations: [],
      };

      render(
        <IndicatorLineChartCard
          indicator={indicatorWithoutFrench}
          peerGroupName="Trader / Processor"
        />
      );

      const infoBtn = screen.getByRole("button", {
        name: /about/i,
      });

      fireEvent.mouseOver(infoBtn);
      expect(
        await screen.findByText("Fallback English description")
      ).toBeInTheDocument();
    });
  });
});
