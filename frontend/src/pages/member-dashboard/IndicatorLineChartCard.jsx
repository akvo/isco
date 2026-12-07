import React, { useMemo } from "react";
import PropTypes from "prop-types";
import { Card, Tag, Table, Tooltip } from "antd";
import { InfoCircleOutlined } from "@ant-design/icons";
import { Line } from "akvo-charts";
import "akvo-charts/dist/index.css";
import { store } from "../../lib";
import { uiText } from "../../static";

const DEFAULT_LOREM_IPSUM =
  "Lorem ipsum dolor sit amet, consectetur adipiscing elit. " +
  "Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.";

const computeSeriesScaleFactor = (indicator) => {
  const unit = String(indicator?.unit || "").toLowerCase();
  if (unit === "ratio") {
    return 100;
  }
  const series = indicator?.series || [];
  const numericValues = [];
  series.forEach((pt) => {
    [pt?.member, pt?.isco_median, pt?.gisco_median].forEach((val) => {
      if (val !== null && typeof val !== "undefined") {
        const num = Number(val);
        if (!Number.isNaN(num) && Number.isFinite(num)) {
          numericValues.push(num);
        }
      }
    });
  });
  if (numericValues.length === 0) {
    return 1;
  }
  if (numericValues.some((v) => Math.abs(v) > 1.0)) {
    return 1;
  }
  return 100;
};

const toNumericPercent = (val, scaleFactor = 1) => {
  if (val === null || typeof val === "undefined") {
    return null;
  }
  const num = Number(val);
  if (Number.isNaN(num)) {
    return null;
  }
  return Number((num * scaleFactor).toFixed(1));
};

const formatPercent = (val, naText = "N/A", scaleFactor = 1) => {
  const scaled = toNumericPercent(val, scaleFactor);
  if (scaled === null) {
    return naText;
  }
  return `${scaled.toFixed(1)}%`;
};

const IndicatorLineChartCard = ({
  indicator,
  organisationName = "",
  peerGroupName,
  peerAggregation = "median",
  hideToolbox = false,
}) => {
  const { language } = store.useState((s) => s);
  const activeLang = language?.active || "en";
  const text = useMemo(() => uiText[activeLang] || uiText.en, [activeLang]);

  const activeStrategy = (
    indicator?.peer_aggregation ||
    peerAggregation ||
    "median"
  ).toLowerCase();
  const aggLabels = useMemo(
    () =>
      text.peerAggregationLabels?.[activeStrategy] ||
      text.peerAggregationLabels?.median ||
      {},
    [text, activeStrategy]
  );

  const naLabel = text.dashboardDataUnavailable || "N/A";

  const indicatorName = useMemo(() => {
    if (!indicator) {
      return "";
    }
    return text.indicators?.[indicator.id] || indicator.name;
  }, [indicator, text]);

  const unitName = useMemo(() => {
    if (!indicator?.unit) {
      return "";
    }
    return text.units?.[indicator.unit.toLowerCase()] || indicator.unit;
  }, [indicator, text]);

  const indicatorDescription = useMemo(() => {
    if (!indicator) {
      return "";
    }

    // 1. Check if active language translation exists in indicator.translations
    if (Array.isArray(indicator.translations)) {
      const matched = indicator.translations.find(
        (t) =>
          t.language?.toLowerCase() === activeLang.toLowerCase() &&
          t.description
      );
      if (matched?.description) {
        return matched.description;
      }
    }

    // 2. Check static uiText localization if defined
    if (text.indicatorDescriptions?.[indicator.id]) {
      return text.indicatorDescriptions[indicator.id];
    }

    // 3. Fallback to default indicator description or global placeholder
    return indicator.description || DEFAULT_LOREM_IPSUM;
  }, [indicator, activeLang, text]);

  const scaleFactor = useMemo(
    () => computeSeriesScaleFactor(indicator),
    [indicator]
  );

  const rawConfig = useMemo(() => {
    const seriesData = indicator?.series || [];
    const years = seriesData.map((s) => String(s.year));

    const memberData = seriesData.map((s) =>
      toNumericPercent(s.member, scaleFactor)
    );
    const iscoData = seriesData.map((s) =>
      toNumericPercent(s.isco_median, scaleFactor)
    );
    const giscoData = seriesData.map((s) =>
      toNumericPercent(s.gisco_median, scaleFactor)
    );

    const memberLegend = text.dashboardLegendMember || "Member";
    const iscoLegend =
      aggLabels.iscoLegend || text.dashboardLegendIscoAvg || "ISCO Peer Median";
    const giscoLegend =
      aggLabels.giscoLegend ||
      text.dashboardLegendGiscoAvg ||
      "GISCO Peer Median";
    const slugify = (val) =>
      String(val || "")
        .replace(/[^a-zA-Z0-9_-]+/g, "_")
        .replace(/^_|_$/g, "")
        .toLowerCase();
    const chartFileName =
      [
        slugify(organisationName),
        slugify(indicator?.id || indicatorName || "chart"),
        slugify(peerGroupName),
      ]
        .filter(Boolean)
        .join("_") || "chart";

    return {
      toolbox: {
        show: !hideToolbox,
        feature: {
          saveAsImage: { show: true, name: chartFileName },
          dataView: {
            show: true,
            readOnly: true,
            optionToContent: (opt) => {
              const axisData = opt.xAxis?.[0]?.data || [];
              const seriesList = opt.series || [];
              const escapeHtml = (val) =>
                String(val ?? "")
                  .replace(/&/g, "&amp;")
                  .replace(/</g, "&lt;")
                  .replace(/>/g, "&gt;")
                  .replace(/"/g, "&quot;");
              const headerCells = [
                `<th style="padding:8px 12px;border:1px solid #d9d9d9;background:#fafafa;text-align:left;">${escapeHtml(
                  text.dashboardTableColYear || "Year"
                )}</th>`,
                ...seriesList.map(
                  (s) =>
                    `<th style="padding:8px 12px;border:1px solid #d9d9d9;background:#fafafa;text-align:right;">${escapeHtml(
                      s.name
                    )}</th>`
                ),
              ].join("");
              const bodyRows = axisData
                .map((yr, idx) => {
                  const cells = seriesList
                    .map((s) => {
                      const v = s.data?.[idx];
                      const formatted =
                        v !== null && typeof v !== "undefined"
                          ? `${v}%`
                          : naLabel;
                      return `<td style="padding:6px 12px;border:1px solid #d9d9d9;text-align:right;">${escapeHtml(
                        formatted
                      )}</td>`;
                    })
                    .join("");
                  return `<tr><td style="padding:6px 12px;border:1px solid #d9d9d9;text-align:left;">${escapeHtml(
                    yr
                  )}</td>${cells}</tr>`;
                })
                .join("");
              return `<div style="overflow:auto;max-height:100%;"><table style="width:100%;border-collapse:collapse;font-size:13px;"><thead><tr>${headerCells}</tr></thead><tbody>${bodyRows}</tbody></table></div>`;
            },
          },
          myDownloadCsv: {
            show: true,
            title: "Download CSV",
            icon: "path://M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z",
            onclick: () => {
              const headers = ["Year", memberLegend, iscoLegend, giscoLegend];
              const rows = years.map((yr, idx) => [
                yr,
                memberData[idx] ?? "",
                iscoData[idx] ?? "",
                giscoData[idx] ?? "",
              ]);
              const csvContent = [headers, ...rows]
                .map((row) =>
                  row.map((cell) => JSON.stringify(cell ?? "")).join(",")
                )
                .join("\n");
              const blob = new Blob([csvContent], {
                type: "text/csv;charset=utf-8;",
              });
              const url = URL.createObjectURL(blob);
              const link = document.createElement("a");
              link.href = url;
              link.setAttribute("download", `${chartFileName}.csv`);
              document.body.appendChild(link);
              link.click();
              document.body.removeChild(link);
              URL.revokeObjectURL(url);
            },
          },
        },
      },
      tooltip: {
        trigger: "axis",
        valueFormatter: (value) =>
          value !== null && typeof value !== "undefined"
            ? `${value}%`
            : naLabel,
      },
      legend: {
        show: true,
        top: 0,
        left: "center",
        itemGap: 16,
        data: [memberLegend, iscoLegend, giscoLegend],
        textStyle: {
          fontSize: 12,
          color: "#475569",
        },
      },
      grid: {
        top: 36,
        left: "2%",
        right: "4%",
        bottom: "4%",
        containLabel: true,
      },
      xAxis: {
        type: "category",
        data: years,
        axisLine: { lineStyle: { color: "#cbd5e1" } },
        axisLabel: { color: "#64748b", fontWeight: 500 },
      },
      yAxis: {
        type: "value",
        axisLabel: {
          formatter: "{value}%",
          color: "#64748b",
        },
        splitLine: {
          lineStyle: {
            color: "#f1f5f9",
            type: "dashed",
          },
        },
      },
      series: [
        {
          name: memberLegend,
          type: "line",
          data: memberData,
          itemStyle: { color: "#673016" },
          lineStyle: { width: 3, type: "solid", color: "#673016" },
          symbol: "circle",
          symbolSize: 8,
          connectNulls: false,
        },
        {
          name: iscoLegend,
          type: "line",
          data: iscoData,
          itemStyle: { color: "#0284c7" },
          lineStyle: { width: 2, type: "dashed", color: "#0284c7" },
          symbol: "rect",
          symbolSize: 6,
          connectNulls: false,
        },
        {
          name: giscoLegend,
          type: "line",
          data: giscoData,
          itemStyle: { color: "#f59e0b" },
          lineStyle: { width: 2, type: "dotted", color: "#f59e0b" },
          symbol: "triangle",
          symbolSize: 6,
          connectNulls: false,
        },
      ],
    };
  }, [
    indicator,
    indicatorName,
    organisationName,
    peerGroupName,
    text,
    aggLabels,
    naLabel,
    scaleFactor,
    hideToolbox,
  ]);

  const tableColumns = useMemo(() => {
    return [
      {
        title: text.dashboardTableColYear || "Year",
        dataIndex: "year",
        key: "year",
        align: "left",
        width: 70,
        className: "col-year",
      },
      {
        title: text.dashboardTableColMember || "Member",
        dataIndex: "member",
        key: "member",
        align: "right",
        className: "col-member",
        render: (val) => (
          <span className="member-cell-value">
            {formatPercent(val, naLabel, scaleFactor)}
          </span>
        ),
      },
      {
        title:
          aggLabels.iscoCol ||
          text.dashboardTableColIscoAvg ||
          "ISCO Peer Median",
        dataIndex: "isco_median",
        key: "isco_median",
        align: "right",
        className: "col-isco",
        render: (val) => formatPercent(val, naLabel, scaleFactor),
      },
      {
        title:
          aggLabels.giscoCol ||
          text.dashboardTableColGiscoAvg ||
          "GISCO Peer Median",
        dataIndex: "gisco_median",
        key: "gisco_median",
        align: "right",
        className: "col-gisco",
        render: (val) => formatPercent(val, naLabel, scaleFactor),
      },
    ];
  }, [text, aggLabels, naLabel, scaleFactor]);

  const tableDataSource = useMemo(() => {
    return (indicator?.series || []).map((s) => ({
      key: s.year,
      year: s.year,
      member: s.member,
      isco_median: s.isco_median,
      gisco_median: s.gisco_median,
    }));
  }, [indicator]);

  const isLowerBetter = indicator?.higher_is_better === false;

  return (
    <Card
      className="indicator-card indicator-chart-card"
      title={
        <div className="card-title-container">
          <div className="card-title-top-row">
            <span className="indicator-name">{indicatorName}</span>
          </div>
          <div className="card-title-sub-row">
            {indicator?.country && (
              <Tag className="scope-tag">{indicator.country}</Tag>
            )}
            {unitName && <Tag className="unit-tag">{unitName}</Tag>}
            {peerGroupName && (
              <span className="peer-group-hint" style={{ display: "none" }}>
                {peerGroupName}
              </span>
            )}
            {isLowerBetter && (
              <Tag
                className="polarity-badge polarity-badge-lower"
                color="orange"
              >
                ↓ {text.dashboardPolarityLowerBetter || "Lower is better"}
              </Tag>
            )}
            {!isLowerBetter && (
              <Tag className="polarity-badge polarity-badge-higher">
                ↑ {text.dashboardPolarityHigherBetter || "Higher is better"}
              </Tag>
            )}
          </div>
        </div>
      }
      extra={
        <div className="card-extra-actions">
          <Tooltip
            title={indicatorDescription}
            placement="topRight"
            overlayClassName="chart-info-tooltip"
          >
            <button
              type="button"
              className="chart-info-btn"
              aria-label={`About ${indicatorName}`}
            >
              <InfoCircleOutlined className="chart-info-icon" />
            </button>
          </Tooltip>
        </div>
      }
    >
      <div className="chart-canvas-wrapper">
        <Line rawConfig={rawConfig} />
      </div>

      <div className="accompanying-data-grid">
        <Table
          dataSource={tableDataSource}
          columns={tableColumns}
          pagination={false}
          size="small"
          bordered={false}
          className="indicator-compact-table"
        />
      </div>
    </Card>
  );
};

IndicatorLineChartCard.propTypes = {
  indicator: PropTypes.shape({
    id: PropTypes.string,
    name: PropTypes.string,
    country: PropTypes.string,
    unit: PropTypes.string,
    chart_type: PropTypes.string,
    higher_is_better: PropTypes.bool,
    description: PropTypes.string,
    translations: PropTypes.arrayOf(
      PropTypes.shape({
        language: PropTypes.string,
        description: PropTypes.string,
      })
    ),
    series: PropTypes.arrayOf(
      PropTypes.shape({
        year: PropTypes.oneOfType([PropTypes.number, PropTypes.string]),
        member: PropTypes.number,
        isco_median: PropTypes.number,
        gisco_median: PropTypes.number,
      })
    ),
  }),
  organisationName: PropTypes.string,
  peerGroupName: PropTypes.string,
  peerAggregation: PropTypes.string,
};

IndicatorLineChartCard.defaultProps = {
  indicator: null,
  organisationName: "",
  peerGroupName: "",
  peerAggregation: "median",
};

export default IndicatorLineChartCard;
