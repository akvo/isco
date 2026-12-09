import React, {
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
} from "react";
import "./styles.scss";
import {
  Row,
  Col,
  Typography,
  Card,
  Tag,
  Select,
  Skeleton,
  Alert,
  Empty,
  Button,
  Modal,
  Spin,
  message as antMessage,
} from "antd";
import {
  DownOutlined,
  RightOutlined,
  LoadingOutlined,
} from "@ant-design/icons";
import IndicatorLineChartCard from "./IndicatorLineChartCard";
import MemberFeedbackBanner from "./MemberFeedbackBanner";
import { store, api } from "../../lib";
import { globalSelectProps } from "../../lib/util";
import { uiText } from "../../static";

const { Title, Text } = Typography;
const { Option } = Select;

const SHOW_PEER_GROUP_SELECTOR = false;

const getCleanOrgId = (org) => {
  if (!org) {
    return null;
  }
  if (typeof org === "object") {
    return org.id ? Number(org.id) : null;
  }
  const num = Number(org);
  return Number.isNaN(num) ? null : num;
};

const MemberDashboardPage = () => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [dashboardData, setDashboardData] = useState(null);

  const { user, optionValues, language } = store.useState((s) => s);
  const activeLang = language?.active || "en";
  const text = useMemo(() => uiText[activeLang] || uiText.en, [activeLang]);

  const isAdmin = user?.role === "secretariat_admin";
  const [selectedOrgId, setSelectedOrgId] = useState(() =>
    getCleanOrgId(user?.organisation)
  );
  const [selectedPeerGroupId, setSelectedPeerGroupId] = useState(null);
  const [collapsedChallenges, setCollapsedChallenges] = useState({});
  const [isPrinting, setIsPrinting] = useState(false);
  const abortControllerRef = useRef(null);
  const originalTitleRef = useRef(document.title);
  const printTimerRef = useRef(null);

  useEffect(() => {
    const handleBeforePrint = () => setIsPrinting(true);
    const handleAfterPrint = () => {
      setIsPrinting(false);
      document.title = originalTitleRef.current;
    };
    window.addEventListener("beforeprint", handleBeforePrint);
    window.addEventListener("afterprint", handleAfterPrint);
    return () => {
      window.removeEventListener("beforeprint", handleBeforePrint);
      window.removeEventListener("afterprint", handleAfterPrint);
      if (printTimerRef.current) {
        clearTimeout(printTimerRef.current);
      }
    };
  }, []);

  const toggleChallenge = useCallback((challengeId, defaultCollapsed) => {
    setCollapsedChallenges((prev) => {
      const current =
        challengeId in prev ? prev[challengeId] : defaultCollapsed;
      return {
        ...prev,
        [challengeId]: !current,
      };
    });
  }, []);

  const isOrgListLoaded = Boolean(
    optionValues?.organisationInSameIscoLoaded ||
      (optionValues?.organisationInSameIsco &&
        optionValues.organisationInSameIsco.length > 0)
  );

  const availableOrganisations = useMemo(() => {
    return (optionValues?.organisationInSameIsco || []).filter(
      (o) => o?.active && o?.has_peer_group !== false
    );
  }, [optionValues]);

  // Sync selectedOrgId when user profile or eligible org list loads
  useEffect(() => {
    if (!isAdmin) {
      const cleanId = getCleanOrgId(user?.organisation);
      if (cleanId && !selectedOrgId) {
        setSelectedOrgId(cleanId);
      }
      return;
    }
    if (!isOrgListLoaded) {
      return;
    }
    if (availableOrganisations.length === 0) {
      if (selectedOrgId !== null) {
        setSelectedOrgId(null);
      }
      return;
    }
    const hasSelected = availableOrganisations.some(
      (o) => Number(o.id) === Number(selectedOrgId)
    );
    if (!hasSelected) {
      const ownOrgId = getCleanOrgId(user?.organisation);
      const ownOrgValid = availableOrganisations.some(
        (o) => Number(o.id) === ownOrgId
      );
      setSelectedOrgId(ownOrgValid ? ownOrgId : availableOrganisations[0].id);
    }
  }, [
    isAdmin,
    isOrgListLoaded,
    availableOrganisations,
    user?.organisation,
    selectedOrgId,
  ]);

  const fetchDashboard = useCallback(
    async (orgId, peerGroupId) => {
      // Cancel prior pending request if in-flight
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      abortControllerRef.current = new AbortController();

      try {
        setLoading(true);
        setError(null);

        const params = {};
        const cleanOrgId = getCleanOrgId(orgId);
        if (isAdmin && cleanOrgId) {
          params.organisation_id = cleanOrgId;
        }
        if (peerGroupId) {
          params.peer_group_id = peerGroupId;
        }

        const res = await api.get("/visualization/individual-dashboard", {
          params,
          signal: abortControllerRef.current.signal,
        });

        setDashboardData(res.data);
        setLoading(false);
      } catch (err) {
        // Ignore aborted errors
        if (err?.name === "CanceledError" || err?.name === "AbortError") {
          return;
        }
        setError(
          err?.response?.data?.detail ||
            err?.message ||
            "Failed to load dashboard"
        );
        setLoading(false);
      }
    },
    [isAdmin]
  );

  useEffect(() => {
    if (isAdmin) {
      if (!isOrgListLoaded) {
        return;
      }
      if (availableOrganisations.length === 0) {
        setDashboardData(null);
        setError(null);
        setLoading(false);
        return;
      }
      const isSelectedValid = availableOrganisations.some(
        (o) => Number(o.id) === Number(selectedOrgId)
      );
      if (!selectedOrgId || !isSelectedValid) {
        return;
      }
    }

    fetchDashboard(selectedOrgId, selectedPeerGroupId);

    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, [
    isAdmin,
    isOrgListLoaded,
    availableOrganisations,
    fetchDashboard,
    selectedOrgId,
    selectedPeerGroupId,
  ]);

  const handleOrganisationChange = (newOrgId) => {
    setSelectedOrgId(newOrgId);
    setSelectedPeerGroupId(null);
  };

  const handlePeerGroupChange = (newPgId) => {
    setSelectedPeerGroupId(newPgId);
  };

  const [downloadingTemplate, setDownloadingTemplate] = useState(false);

  const activeYear = useMemo(() => {
    if (dashboardData?.years && dashboardData.years.length > 0) {
      return Math.max(...dashboardData.years);
    }
    return new Date().getFullYear() - 1;
  }, [dashboardData]);

  const handleDownloadTemplate = async () => {
    try {
      setDownloadingTemplate(true);
      const res = await api.get(
        `/visualization/member-messages/template?year=${activeYear}`,
        { responseType: "blob" }
      );
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute(
        "download",
        `ISCO_Member_Feedback_Template_${activeYear}.xlsx`
      );
      document.body.appendChild(link);
      link.click();
      link.parentNode.removeChild(link);
      window.URL.revokeObjectURL(url);
    } catch (err) {
      antMessage.error(
        text.feedbackDownloadError || "Failed to download feedback template"
      );
    } finally {
      setDownloadingTemplate(false);
    }
  };

  const handleRetry = () => {
    fetchDashboard(selectedOrgId, selectedPeerGroupId);
  };

  const yearsRange = useMemo(() => {
    if (!dashboardData?.years || !dashboardData.years.length) {
      return "";
    }
    const sorted = [...dashboardData.years].sort((a, b) => a - b);
    if (sorted.length === 1) {
      return `${sorted[0]}`;
    }
    return `${sorted[0]} - ${sorted[sorted.length - 1]}`;
  }, [dashboardData]);

  // availableOrganisations and isOrgListLoaded declared above for admin sync

  const displayedOrgName = useMemo(() => {
    const targetId = isAdmin
      ? getCleanOrgId(selectedOrgId) || getCleanOrgId(user?.organisation)
      : getCleanOrgId(user?.organisation);

    if (
      user?.organisation &&
      typeof user.organisation === "object" &&
      user.organisation.name &&
      (!targetId || getCleanOrgId(user.organisation) === targetId)
    ) {
      return user.organisation.name;
    }

    const pool = [
      ...(optionValues?.organisationInSameIsco || []),
      ...(optionValues?.organisation || []),
    ];
    const matched = pool.find((o) => Number(o?.id) === targetId);
    return matched?.name || "";
  }, [isAdmin, selectedOrgId, user?.organisation, optionValues]);

  const assignedPeerGroup = dashboardData?.assigned_peer_group || null;
  const activeBenchmarkPeerGroup =
    dashboardData?.active_peer_group || assignedPeerGroup;
  const activePeerAggregation = (
    dashboardData?.peer_aggregation || "median"
  ).toLowerCase();
  const activeSubtitleSuffix =
    text.peerAggregationLabels?.[activePeerAggregation]?.subtitleSuffix ||
    text.dashboardSubtitleSuffix;

  const availablePeerGroups = useMemo(() => {
    if (dashboardData?.peer_groups && dashboardData.peer_groups.length > 0) {
      return dashboardData.peer_groups;
    }
    if (activeBenchmarkPeerGroup) {
      return [activeBenchmarkPeerGroup];
    }
    return [];
  }, [dashboardData, activeBenchmarkPeerGroup]);

  const getPeerGroupName = (peerGroup) => {
    if (!peerGroup) {
      return "";
    }
    return text.peerGroups?.[peerGroup.code] || peerGroup.name || "Peer Group";
  };

  const getChallengeName = (challenge) => {
    if (!challenge) {
      return "";
    }
    return text.challenges?.[challenge.id] || challenge.name;
  };

  const getIndicatorCountLabel = (count) => {
    const noun =
      count === 1
        ? text.dashboardIndicatorCountSingular || "indicator"
        : text.dashboardIndicatorCountPlural || "indicators";
    return `${count} ${noun}`;
  };

  return (
    <div className="member-dashboard-page bg-grey">
      <div className="member-dashboard-container">
        {/* Header Shell */}
        <header className="dashboard-header">
          <Row align="middle" justify="space-between" gutter={[24, 24]}>
            <Col xs={24} md={isAdmin ? 15 : 24} className="header-main">
              <span className="dashboard-eyebrow">
                {text.dashboardEyebrow || "ISCO Sustainability Reporting Back"}
              </span>

              {loading && !dashboardData ? (
                <Skeleton
                  active
                  paragraph={{ rows: 2, width: ["80%", "60%"] }}
                  title={{ width: "50%" }}
                />
              ) : !error && dashboardData?.challenges?.length > 0 ? (
                <>
                  <Title level={2} className="dashboard-title">
                    {text.dashboardTitle}
                    {displayedOrgName ? ` – ${displayedOrgName}` : ""}
                  </Title>
                  <Text className="dashboard-subtitle">
                    {text.dashboardSubtitlePrefix}{" "}
                    {getPeerGroupName(activeBenchmarkPeerGroup)}{" "}
                    {activeSubtitleSuffix} {yearsRange ? `(${yearsRange})` : ""}
                  </Text>
                  <div className="header-credentials-bar">
                    {assignedPeerGroup && (
                      <Tag className="peer-group-tag">
                        {text.peerGroupBadgePrefix}:{" "}
                        {getPeerGroupName(assignedPeerGroup)}
                      </Tag>
                    )}
                    {SHOW_PEER_GROUP_SELECTOR &&
                      dashboardData?.enable_peer_group_filter &&
                      availablePeerGroups.length > 0 && (
                        <div className="peer-group-filter-wrapper">
                          <span className="peer-group-filter-label">
                            {text.peerGroupFilterLabel ||
                              "Benchmark Peer Group"}
                            :
                          </span>
                          <Select
                            data-testid="peer-group-selector"
                            className="peer-group-select"
                            placeholder={
                              text.selectPeerGroupPlaceholder ||
                              "Select Peer Group"
                            }
                            value={
                              selectedPeerGroupId ||
                              activeBenchmarkPeerGroup?.id
                            }
                            onChange={handlePeerGroupChange}
                            dropdownMatchSelectWidth={false}
                            {...globalSelectProps}
                          >
                            {availablePeerGroups.map((pg) => (
                              <Option key={pg.id} value={pg.id}>
                                {getPeerGroupName(pg)}
                              </Option>
                            ))}
                          </Select>
                        </div>
                      )}
                    {yearsRange && (
                      <span className="year-range-chip">
                        <span className="chip-label">{yearsRange}</span>
                      </span>
                    )}
                    <Button
                      type="default"
                      size="small"
                      loading={isPrinting}
                      className="print-dashboard-btn"
                      data-testid="print-dashboard-btn"
                      onClick={() => {
                        originalTitleRef.current = document.title;
                        const memberSlug = (displayedOrgName || "member")
                          .replace(/[^a-zA-Z0-9_-]+/g, "_")
                          .replace(/^_|_$/g, "");
                        const peerSlug = (
                          getPeerGroupName(activeBenchmarkPeerGroup) || "peer"
                        )
                          .replace(/[^a-zA-Z0-9_-]+/g, "_")
                          .replace(/^_|_$/g, "");
                        const timestamp = new Date()
                          .toISOString()
                          .replace(/[:.]/g, "-");
                        document.title = `${memberSlug}_${peerSlug}_${timestamp}`;
                        setIsPrinting(true);
                        if (printTimerRef.current) {
                          clearTimeout(printTimerRef.current);
                        }
                        printTimerRef.current = setTimeout(
                          () => window.print(),
                          1500
                        );
                      }}
                    >
                      {text.printDashboardBtn || "Print / Save as PDF"}
                    </Button>
                  </div>
                </>
              ) : (
                <Title level={2} className="dashboard-title">
                  {text.dashboardTitle}
                </Title>
              )}
            </Col>

            {/* Secretariat Organisation Switcher */}
            {isAdmin && (
              <Col xs={24} md={9} className="secretariat-switcher-wrapper">
                <div className="secretariat-toolbar">
                  <div className="toolbar-top">
                    <span className="admin-mode-pill">
                      {text.dashboardAdminMode || "Secretariat Administration"}
                    </span>
                    <span className="switcher-label">
                      {text.selectOrganisationPlaceholder}
                    </span>
                  </div>
                  <Select
                    data-testid="secretariat-org-switcher"
                    className="secretariat-org-select"
                    showSearch
                    placeholder={text.selectOrganisationPlaceholder}
                    optionFilterProp="children"
                    value={selectedOrgId || void 0}
                    onChange={handleOrganisationChange}
                    {...globalSelectProps}
                  >
                    {availableOrganisations.map((org) => (
                      <Option key={org.id} value={org.id}>
                        {org.name}
                      </Option>
                    ))}
                  </Select>
                </div>
              </Col>
            )}
          </Row>
        </header>

        {/* Annual Reporting Feedback Summary Banner */}
        {!loading && !error && (
          <MemberFeedbackBanner
            message={dashboardData?.member_message}
            messages={dashboardData?.member_messages}
            year={activeYear}
            activeLang={activeLang}
            isAdmin={isAdmin}
            onDownloadTemplate={handleDownloadTemplate}
            isDownloadingTemplate={downloadingTemplate}
          />
        )}

        {/* Content-Shaped Zero-CLS Skeleton */}
        {loading && (
          <div className="dashboard-skeleton-grid">
            {[1, 2].map((sIndex) => (
              <div key={sIndex} className="skeleton-challenge-block">
                <Skeleton.Input
                  active
                  size="small"
                  style={{ width: 220, marginBottom: 16 }}
                />
                <Row gutter={[24, 24]}>
                  <Col xs={24} lg={12}>
                    <div className="skeleton-card">
                      <Skeleton active paragraph={{ rows: 4 }} />
                    </div>
                  </Col>
                  <Col xs={24} lg={12}>
                    <div className="skeleton-card">
                      <Skeleton active paragraph={{ rows: 4 }} />
                    </div>
                  </Col>
                </Row>
              </div>
            ))}
          </div>
        )}

        {!loading && error && (
          <div className="dashboard-error-alert">
            <Alert
              message={text.dashboardErrorTitle}
              description={String(error)}
              type="error"
              showIcon
              action={
                <Button
                  size="small"
                  type="primary"
                  danger
                  onClick={handleRetry}
                  className="retry-btn"
                >
                  {text.dashboardRetryBtn}
                </Button>
              }
            />
          </div>
        )}

        {!loading &&
          !error &&
          (!dashboardData?.challenges ||
            dashboardData.challenges.length === 0) && (
            <div className="dashboard-empty">
              <Empty
                description={text.dashboardEmptyDesc}
                image={Empty.PRESENTED_IMAGE_SIMPLE}
              />
            </div>
          )}

        {!loading &&
          !error &&
          dashboardData?.challenges &&
          dashboardData.challenges.length > 0 && (
            <main className="dashboard-challenges-container">
              {dashboardData.challenges.map((challenge, challengeIndex) => {
                const indicatorCount = challenge.indicators?.length || 0;
                const defaultCollapsed = challengeIndex !== 0;
                const isCollapsed = isPrinting
                  ? false
                  : challenge.id in collapsedChallenges
                  ? collapsedChallenges[challenge.id]
                  : defaultCollapsed;
                return (
                  <section key={challenge.id} className="challenge-section">
                    <div
                      className="challenge-header-bar"
                      role="button"
                      tabIndex={0}
                      aria-expanded={!isCollapsed}
                      data-testid={`challenge-toggle-${challenge.id}`}
                      onClick={() =>
                        toggleChallenge(challenge.id, defaultCollapsed)
                      }
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          toggleChallenge(challenge.id, defaultCollapsed);
                        }
                      }}
                    >
                      <div className="challenge-title-wrap">
                        <span className="challenge-collapse-icon">
                          {isCollapsed ? <RightOutlined /> : <DownOutlined />}
                        </span>
                        <span className="challenge-pillar-indicator" />
                        <Title level={4} className="challenge-title">
                          {getChallengeName(challenge)}
                        </Title>
                      </div>
                      <span className="indicator-count-badge">
                        {getIndicatorCountLabel(indicatorCount)}
                      </span>
                    </div>

                    {!isCollapsed && (
                      <Row gutter={[24, 24]}>
                        {(challenge.indicators || []).map(
                          (indicator, index) => {
                            const isOddTotal = indicatorCount % 2 !== 0;
                            const isLast = index === indicatorCount - 1;
                            const colSpan = isPrinting
                              ? 12
                              : isOddTotal && isLast
                              ? 24
                              : 12;

                            return (
                              <Col
                                xs={24}
                                lg={colSpan}
                                key={`${indicator.id}-${
                                  isPrinting ? "print" : "view"
                                }`}
                              >
                                <IndicatorLineChartCard
                                  indicator={indicator}
                                  organisationName={displayedOrgName}
                                  peerGroupName={getPeerGroupName(
                                    activeBenchmarkPeerGroup
                                  )}
                                  peerAggregation={activePeerAggregation}
                                  questionMetadata={
                                    dashboardData?.question_metadata
                                  }
                                  hideToolbox={isPrinting}
                                />
                              </Col>
                            );
                          }
                        )}

                        {(!challenge.indicators ||
                          challenge.indicators.length === 0) && (
                          <Col span={24}>
                            <Card className="indicator-card empty-indicator-card">
                              <div className="empty-challenge-body">
                                <Text type="secondary">
                                  {text.dashboardNoIndicators}
                                </Text>
                              </div>
                            </Card>
                          </Col>
                        )}
                      </Row>
                    )}
                  </section>
                );
              })}
            </main>
          )}
      </div>
      <Modal
        visible={isPrinting}
        footer={null}
        closable={false}
        centered
        width={320}
      >
        <div style={{ textAlign: "center", padding: "24px 0" }}>
          <Spin
            indicator={
              <LoadingOutlined
                style={{ fontSize: 36, color: "#673016" }}
                spin
              />
            }
          />
          <div style={{ marginTop: 16 }}>
            {text.preparingPrint || "Preparing PDF..."}
          </div>
        </div>
      </Modal>
    </div>
  );
};

export default MemberDashboardPage;
