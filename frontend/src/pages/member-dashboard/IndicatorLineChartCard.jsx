import React, { useMemo, useCallback } from "react";
import PropTypes from "prop-types";
import { Card, Tag, Table, Tooltip, Button } from "antd";
import { InfoCircleOutlined } from "@ant-design/icons";
import { FaFileExcel } from "react-icons/fa";
import { Excel } from "antd-table-saveas-excel";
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

export const escapeHtml = (val) =>
  String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const resolveQuestionCommentLabel = (
  group,
  activeLang = "en",
  questionMetadata = null
) => {
  if (!group || typeof group !== "object") {
    return "";
  }
  const qKey =
    group.question_id !== null && typeof group.question_id !== "undefined"
      ? String(group.question_id)
      : null;
  const meta =
    qKey && questionMetadata && typeof questionMetadata === "object"
      ? questionMetadata[qKey]
      : null;
  const translations = meta?.translations ?? group.translations;
  const fallbackName = meta?.name ?? group.question_name ?? "";
  const langLower = String(activeLang || "en").toLowerCase();
  if (Array.isArray(translations)) {
    const matched = translations.find(
      (t) => t?.language?.toLowerCase() === langLower && t?.name
    );
    if (matched?.name) {
      return String(matched.name).trim();
    }
  }
  return String(fallbackName).trim();
};

export const formatChartTooltip = (
  params,
  seriesData = [],
  naLabel = "N/A",
  commentsLabel = "Comments",
  activeLang = "en",
  questionMetadata = null
) => {
  if (!Array.isArray(params) || params.length === 0) {
    return "";
  }
  const first = params[0];
  const yearLabel = escapeHtml(first?.axisValueLabel ?? first?.axisValue ?? "");
  const rowsHtml = params
    .map((item) => {
      const val =
        item?.value !== null && typeof item?.value !== "undefined"
          ? `${escapeHtml(item.value)}%`
          : escapeHtml(naLabel);
      const marker = item?.marker || "";
      const name = escapeHtml(item?.seriesName || "");
      return `<div style="display:flex;justify-content:space-between;gap:12px;"><span>${marker}${name}</span><strong>${val}</strong></div>`;
    })
    .join("");

  const dataIndex = first?.dataIndex;
  const rawComments =
    typeof dataIndex === "number" ? seriesData?.[dataIndex]?.comments : null;

  const commentGroups = [];
  if (Array.isArray(rawComments)) {
    const legacyStrings = [];
    rawComments.forEach((entry) => {
      if (typeof entry === "string") {
        const trimmed = entry.trim();
        if (trimmed) {
          legacyStrings.push(trimmed);
        }
      } else if (entry && typeof entry === "object") {
        const cleanComments = Array.isArray(entry.comments)
          ? entry.comments
              .map((c) => (typeof c === "string" ? c.trim() : ""))
              .filter(Boolean)
          : [];
        if (cleanComments.length > 0) {
          commentGroups.push({
            label: resolveQuestionCommentLabel(
              entry,
              activeLang,
              questionMetadata
            ),
            comments: cleanComments,
          });
        }
      }
    });
    if (legacyStrings.length > 0) {
      commentGroups.push({ label: "", comments: legacyStrings });
    }
  }

  let commentsHtml = "";
  if (commentGroups.length > 0) {
    const itemsHtml = commentGroups
      .map((group) => {
        const bullets = group.comments
          .map(
            (c) => `<div style="margin-top:2px;">&bull; ${escapeHtml(c)}</div>`
          )
          .join("");
        const labelHtml = group.label
          ? `<div style="font-size:11px;font-weight:600;color:#334155;margin-top:4px;">${escapeHtml(
              group.label
            )}</div>`
          : "";
        return `${labelHtml}${bullets}`;
      })
      .join("");
    commentsHtml = `<div style="max-width:340px;white-space:normal;word-break:break-word;margin-top:8px;padding-top:6px;border-top:1px solid #e2e8f0;font-size:12px;color:#475569;"><div style="font-weight:600;color:#1e293b;margin-bottom:2px;">${escapeHtml(
      commentsLabel
    )}</div>${itemsHtml}</div>`;
  }

  return `<div style="min-width:160px;"><div style="font-weight:600;margin-bottom:4px;">${yearLabel}</div>${rowsHtml}${commentsHtml}</div>`;
};

const IndicatorLineChartCard = ({
  indicator,
  organisationName = "",
  peerGroupName,
  peerAggregation = "median",
  questionMetadata = null,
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
    const normalized = indicator.unit.toLowerCase();
    const displayUnit = normalized === "ratio" ? "percentage" : normalized;
    return (
      text.units?.[displayUnit] ||
      (displayUnit === "percentage" ? "Percentage" : indicator.unit)
    );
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

  const chartSeriesMeta = useMemo(() => {
    const seriesData = indicator?.series || [];
    const years = seriesData.map((s) => String(s.year));

    const memberData = seriesData.map((s) =>
      toNumericPercent(s.member, scaleFactor)
    );
    const giscoData = seriesData.map((s) =>
      toNumericPercent(s.gisco_median, scaleFactor)
    );
    const iscoData = seriesData.map((s) =>
      toNumericPercent(s.isco_median, scaleFactor)
    );

    const memberLegend = text.dashboardLegendMember || "Member";
    const giscoLegend =
      aggLabels.giscoLegend ||
      text.dashboardLegendGiscoAvg ||
      "GISCO Peer Median";
    const iscoLegend =
      aggLabels.iscoLegend || text.dashboardLegendIscoAvg || "ISCO Peer Median";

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
      years,
      memberData,
      giscoData,
      iscoData,
      memberLegend,
      giscoLegend,
      iscoLegend,
      chartFileName,
    };
  }, [
    indicator,
    indicatorName,
    organisationName,
    peerGroupName,
    text,
    aggLabels,
    scaleFactor,
  ]);

  const handleDownloadXlsx = useCallback(() => {
    const {
      years,
      memberData,
      giscoData,
      iscoData,
      memberLegend,
      giscoLegend,
      iscoLegend,
      chartFileName,
    } = chartSeriesMeta;
    const columns = [
      { title: text.dashboardTableColYear || "Year", dataIndex: "year" },
      { title: memberLegend, dataIndex: "member" },
      { title: giscoLegend, dataIndex: "gisco" },
      { title: iscoLegend, dataIndex: "isco" },
    ];
    const rows = years.map((yr, idx) => ({
      year: yr,
      member: memberData[idx] ?? "",
      gisco: giscoData[idx] ?? "",
      isco: iscoData[idx] ?? "",
    }));
    const excel = new Excel();
    excel
      .addSheet("data")
      .addColumns(columns)
      .addDataSource(rows)
      .saveAs(`${chartFileName}.xlsx`);
  }, [chartSeriesMeta, text]);

  const rawConfig = useMemo(() => {
    const {
      years,
      memberData,
      giscoData,
      iscoData,
      memberLegend,
      giscoLegend,
      iscoLegend,
      chartFileName,
    } = chartSeriesMeta;

    return {
      toolbox: {
        show: !hideToolbox,
        feature: {
          saveAsImage: { show: true, name: chartFileName },
        },
      },
      tooltip: {
        trigger: "axis",
        confine: true,
        formatter: (params) =>
          formatChartTooltip(
            params,
            indicator?.series || [],
            naLabel,
            text.dashboardTooltipComments || "Comments",
            activeLang,
            questionMetadata
          ),
      },
      legend: {
        show: true,
        top: 0,
        left: "center",
        itemGap: 16,
        data: [memberLegend, giscoLegend, iscoLegend],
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
          name: giscoLegend,
          type: "line",
          data: giscoData,
          itemStyle: { color: "#f59e0b" },
          lineStyle: { width: 2, type: "dotted", color: "#f59e0b" },
          symbol: "triangle",
          symbolSize: 6,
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
      ],
    };
  }, [
    chartSeriesMeta,
    indicator,
    naLabel,
    hideToolbox,
    text,
    activeLang,
    questionMetadata,
  ]);

  const tableColumns = useMemo(() => {
    const baseColumns = [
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
          aggLabels.giscoCol ||
          text.dashboardTableColGiscoAvg ||
          "GISCO Peer Median",
        dataIndex: "gisco_median",
        key: "gisco_median",
        align: "right",
        className: "col-gisco",
        render: (val) => formatPercent(val, naLabel, scaleFactor),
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
    ];

    if (!hideToolbox) {
      baseColumns.push({
        title: (
          <Tooltip title={text.dashboardDownloadXlsx || "Download XLSX"}>
            <Button
              type="text"
              size="small"
              icon={<FaFileExcel />}
              onClick={handleDownloadXlsx}
              className="download-xlsx-btn"
              data-testid="download-xlsx-btn"
              aria-label={text.dashboardDownloadXlsx || "Download XLSX"}
            />
          </Tooltip>
        ),
        key: "download_xlsx",
        align: "right",
        width: 36,
        className: "col-action",
        render: () => null,
      });
    }

    return baseColumns;
  }, [text, aggLabels, naLabel, scaleFactor, hideToolbox, handleDownloadXlsx]);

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
        comments: PropTypes.arrayOf(
          PropTypes.oneOfType([
            PropTypes.string,
            PropTypes.shape({
              question_id: PropTypes.number,
              question_name: PropTypes.string,
              translations: PropTypes.arrayOf(
                PropTypes.shape({
                  language: PropTypes.string,
                  name: PropTypes.string,
                })
              ),
              comments: PropTypes.arrayOf(PropTypes.string),
            }),
          ])
        ),
      })
    ),
  }),
  organisationName: PropTypes.string,
  peerGroupName: PropTypes.string,
  peerAggregation: PropTypes.string,
  questionMetadata: PropTypes.objectOf(
    PropTypes.shape({
      name: PropTypes.string,
      translations: PropTypes.arrayOf(
        PropTypes.shape({
          language: PropTypes.string,
          name: PropTypes.string,
        })
      ),
    })
  ),
  hideToolbox: PropTypes.bool,
};

IndicatorLineChartCard.defaultProps = {
  indicator: null,
  organisationName: "",
  peerGroupName: "",
  peerAggregation: "median",
  questionMetadata: null,
  hideToolbox: false,
};

export default IndicatorLineChartCard;
