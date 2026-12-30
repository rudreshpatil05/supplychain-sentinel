
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";

import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CircleAlert,
  Clock3,
  FileSearch,
  Filter,
  Info,
  RefreshCw,
  Search,
  ShieldCheck,
  ThumbsDown,
  XCircle,
} from "lucide-react";

import {
  getDecisionAudits,
  getDecisionAuditSummary,
  reviewDecisionAudit,
} from "../lib/api";

import type {
  DecisionAudit,
  DecisionAuditStatus,
  DecisionAuditSummary,
} from "../types/api";

// ============================================
// COMPONENT TYPES
// ============================================

type AuditFilter = "All" | DecisionAuditStatus;

type ReviewAction = "approved" | "rejected" | "dismissed";

// ============================================
// FORMATTERS
// ============================================

function formatNumber(value: number): string {
  return new Intl.NumberFormat("en-IN").format(value);
}

function formatDate(value: string | null): string {
  if (!value) {
    return "Not available";
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Not available";
  }

  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function formatLabel(value: string): string {
  return value
    .replaceAll("_", " ")
    .replace(/\b\w/g, (character) =>
      character.toUpperCase(),
    );
}

function statusClass(status: DecisionAuditStatus): string {
  return `decision-audit-status-${status}`;
}

// ============================================
// STATUS BADGE
// ============================================

function AuditStatusBadge({
  status,
}: {
  status: DecisionAuditStatus;
}) {
  return (
    <span
      className={`decision-audit-status ${statusClass(status)}`}
    >
      <span />
      {formatLabel(status)}
    </span>
  );
}

// ============================================
// AUDIT DETAILS
// ============================================

function AuditDetails({
  audit,
}: {
  audit: DecisionAudit;
}) {
  return (
    <div className="decision-audit-details">
      <div className="decision-audit-detail-section">
        <div className="decision-audit-detail-heading">
          <FileSearch size={17} />
          <h4>Recommendation</h4>
        </div>

        <p>{audit.recommendation}</p>
      </div>

      <div className="decision-audit-detail-section">
        <div className="decision-audit-detail-heading">
          <ShieldCheck size={17} />
          <h4>Supporting evidence</h4>
        </div>

        {audit.evidence.length > 0 ? (
          <pre className="decision-audit-json">
            {JSON.stringify(audit.evidence, null, 2)}
          </pre>
        ) : (
          <p>No supporting evidence supplied.</p>
        )}
      </div>

      <div className="decision-audit-detail-section">
        <div className="decision-audit-detail-heading">
          <Info size={17} />
          <h4>Assumptions</h4>
        </div>

        {audit.assumptions.length > 0 ? (
          <ul className="decision-audit-assumptions">
            {audit.assumptions.map((assumption, index) => (
              <li key={`${audit.id}-assumption-${index}`}>
                {assumption}
              </li>
            ))}
          </ul>
        ) : (
          <p>No assumptions supplied.</p>
        )}
      </div>

      <div className="decision-audit-detail-section">
        <div className="decision-audit-detail-heading">
          <Clock3 size={17} />
          <h4>Audit timeline</h4>
        </div>

        <div className="decision-audit-timeline">
          <div>
            <span>Created</span>
            <strong>{formatDate(audit.created_at)}</strong>
          </div>

          <div>
            <span>Reviewer</span>
            <strong>{audit.reviewer ?? "Not reviewed"}</strong>
          </div>

          <div>
            <span>Reviewed at</span>
            <strong>{formatDate(audit.reviewed_at)}</strong>
          </div>
        </div>
      </div>

      {audit.review_notes && (
        <div className="decision-audit-detail-section">
          <div className="decision-audit-detail-heading">
            <CheckCircle2 size={17} />
            <h4>Review notes</h4>
          </div>

          <p>{audit.review_notes}</p>
        </div>
      )}
    </div>
  );
}

// ============================================
// MAIN WORKSPACE
// ============================================

export default function DecisionAuditWorkspace() {
  const [audits, setAudits] = useState<DecisionAudit[]>([]);

  const [summary, setSummary] =
    useState<DecisionAuditSummary | null>(null);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState("");

  const [selectedStatus, setSelectedStatus] =
    useState<AuditFilter>("All");

  const [expandedAuditId, setExpandedAuditId] =
    useState<number | null>(null);

  const [reviewer, setReviewer] = useState("");
  const [reviewNotes, setReviewNotes] = useState("");

  const [reviewingId, setReviewingId] =
    useState<number | null>(null);

  const [reviewError, setReviewError] =
    useState<string | null>(null);

  // ============================================
  // LOAD AUDIT DATA
  // ============================================

  const loadData = useCallback(async () => {
    setError(null);

    try {
      const [history, auditSummary] = await Promise.all([
        getDecisionAudits(),
        getDecisionAuditSummary(),
      ]);

      setAudits(history.data);
      setSummary(auditSummary);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load decision audit data.",
      );
    }
  }, []);

  useEffect(() => {
    let active = true;

    async function initialLoad() {
      try {
        const [history, auditSummary] = await Promise.all([
          getDecisionAudits(),
          getDecisionAuditSummary(),
        ]);

        if (!active) {
          return;
        }

        setAudits(history.data);
        setSummary(auditSummary);
        setError(null);
      } catch (err) {
        if (!active) {
          return;
        }

        setError(
          err instanceof Error
            ? err.message
            : "Unable to load decision audit data.",
        );
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void initialLoad();

    return () => {
      active = false;
    };
  }, []);

  // ============================================
  // MANUAL REFRESH
  // ============================================

  async function handleRefresh() {
    setRefreshing(true);

    try {
      await loadData();
    } finally {
      setRefreshing(false);
    }
  }

  // ============================================
  // FILTER AUDIT HISTORY
  // ============================================

  const filteredAudits = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();

    return audits.filter((audit) => {
      const matchesSearch =
        normalizedSearch.length === 0 ||
        [
          audit.id,
          audit.decision_type,
          audit.entity_type,
          audit.entity_id,
          audit.recommendation,
          audit.reviewer ?? "",
        ]
          .join(" ")
          .toLowerCase()
          .includes(normalizedSearch);

      const matchesStatus =
        selectedStatus === "All" ||
        audit.status === selectedStatus;

      return matchesSearch && matchesStatus;
    });
  }, [audits, search, selectedStatus]);

  // ============================================
  // SELECT AUDIT
  // ============================================

  function toggleAudit(audit: DecisionAudit) {
    const isExpanded = expandedAuditId === audit.id;

    setExpandedAuditId(isExpanded ? null : audit.id);

    setReviewer("");
    setReviewNotes("");
    setReviewError(null);
  }

  // ============================================
  // REVIEW DECISION
  // ============================================

  async function handleReview(
    audit: DecisionAudit,
    action: ReviewAction,
  ) {
    const normalizedReviewer = reviewer.trim();

    if (!normalizedReviewer) {
      setReviewError("Enter the reviewer name before submitting.");
      return;
    }

    setReviewingId(audit.id);
    setReviewError(null);

    try {
      await reviewDecisionAudit(audit.id, {
        status: action,
        reviewer: normalizedReviewer,
        review_notes: reviewNotes.trim() || null,
      });

      setExpandedAuditId(null);
      setReviewer("");
      setReviewNotes("");

      await loadData();
    } catch (err) {
      setReviewError(
        err instanceof Error
          ? err.message
          : "Unable to submit the review.",
      );
    } finally {
      setReviewingId(null);
    }
  }

  // ============================================
  // LOADING STATE
  // ============================================

  if (loading) {
    return (
      <section className="decision-audit-state panel">
        <RefreshCw size={24} className="decision-audit-spinner" />

        <h3>Loading decision audit history</h3>

        <p>Retrieving audit records and review statistics.</p>
      </section>
    );
  }

  // ============================================
  // ERROR STATE
  // ============================================

  if (error && !summary) {
    return (
      <section className="decision-audit-state panel">
        <CircleAlert size={30} />

        <h3>Unable to load decision audit</h3>

        <p>{error}</p>

        <button
          type="button"
          className="decision-audit-primary-button"
          onClick={handleRefresh}
        >
          <RefreshCw size={16} />
          Retry
        </button>
      </section>
    );
  }

  const statusSummary = summary?.status_summary;

  const hasActiveFilters =
    search.trim().length > 0 ||
    selectedStatus !== "All";

  function resetFilters() {
    setSearch("");
    setSelectedStatus("All");
    setExpandedAuditId(null);
  }

  // ============================================
  // MAIN RENDER
  // ============================================

  return (
    <div className="decision-audit-workspace">

      {/* READ-ONLY INFORMATION */}

      <section className="decision-audit-notice">
        <div className="decision-audit-notice-icon">
          <ShieldCheck size={19} />
        </div>

        <div>
          <strong>Human-supervised decision management</strong>

          <p>
            Recommendations are recorded with supporting
            evidence and assumptions. Review actions require
            an explicit human decision.
          </p>
        </div>

        <span>HUMAN REVIEW</span>
      </section>

      {/* KPI SUMMARY */}

      <section className="decision-audit-kpi-grid">
        <article className="decision-audit-kpi-card">
          <div>
            <span>Total decisions</span>
            <FileSearch size={18} />
          </div>

          <strong>
            {formatNumber(summary?.total ?? 0)}
          </strong>

          <small>Recorded decisions</small>
        </article>

        <article className="decision-audit-kpi-card pending">
          <div>
            <span>Pending review</span>
            <Clock3 size={18} />
          </div>

          <strong>
            {formatNumber(statusSummary?.pending ?? 0)}
          </strong>

          <small>Awaiting reviewer action</small>
        </article>

        <article className="decision-audit-kpi-card approved">
          <div>
            <span>Approved</span>
            <CheckCircle2 size={18} />
          </div>

          <strong>
            {formatNumber(statusSummary?.approved ?? 0)}
          </strong>

          <small>Accepted recommendations</small>
        </article>

        <article className="decision-audit-kpi-card rejected">
          <div>
            <span>Rejected / dismissed</span>
            <XCircle size={18} />
          </div>

          <strong>
            {formatNumber(
              (statusSummary?.rejected ?? 0) +
              (statusSummary?.dismissed ?? 0),
            )}
          </strong>

          <small>
            Rejected: {statusSummary?.rejected ?? 0}
            {" · "}
            Dismissed: {statusSummary?.dismissed ?? 0}
          </small>
        </article>
      </section>

      {/* AUDIT REGISTER */}

      <section className="decision-audit-register panel">

        <div className="decision-audit-register-heading">
          <div>
            <span className="eyebrow">GOVERNANCE AND TRACEABILITY</span>

            <h2>Decision audit register</h2>

            <p>
              Review recommendations, supporting evidence
              and recorded human decisions.
            </p>
          </div>

          <button
            type="button"
            className="decision-audit-refresh-button"
            onClick={handleRefresh}
            disabled={refreshing}
          >
            <RefreshCw
              size={16}
              className={
                refreshing
                  ? "decision-audit-spinner"
                  : ""
              }
            />

            {refreshing ? "Refreshing..." : "Refresh"}
          </button>
        </div>

        {error && (
          <div className="decision-audit-inline-error">
            <CircleAlert size={16} />
            {error}
          </div>
        )}

        {/* FILTER TOOLBAR */}

        <div className="decision-audit-toolbar">
          <div className="decision-audit-search">
            <Search size={17} />

            <input
              type="search"
              placeholder="Search recommendation, entity or reviewer..."
              value={search}
              onChange={(event) =>
                setSearch(event.target.value)
              }
            />
          </div>

          <label className="decision-audit-filter">
            <Filter size={16} />

            <select
              value={selectedStatus}
              onChange={(event) =>
                setSelectedStatus(
                  event.target.value as AuditFilter,
                )
              }
            >
              <option value="All">All statuses</option>
              <option value="pending">Pending</option>
              <option value="approved">Approved</option>
              <option value="rejected">Rejected</option>
              <option value="dismissed">Dismissed</option>
            </select>
          </label>

          {hasActiveFilters && (
            <button
              type="button"
              className="decision-audit-reset-button"
              onClick={resetFilters}
            >
              Clear filters
            </button>
          )}
        </div>

        {/* REGISTER COUNT */}

        <div className="decision-audit-register-meta">
          <span>
            Showing {filteredAudits.length} of{" "}
            {audits.length} loaded records
          </span>

          <span>
            Latest 50 records
          </span>
        </div>

        {/* AUDIT ROWS */}

        {filteredAudits.length > 0 ? (
          <div className="decision-audit-list">

            <div className="decision-audit-list-header">
              <span>DECISION</span>
              <span>ENTITY</span>
              <span>CREATED</span>
              <span>STATUS</span>
              <span />
            </div>

            {filteredAudits.map((audit) => {
              const expanded =
                expandedAuditId === audit.id;

              return (
                <article
                  className="decision-audit-row"
                  key={audit.id}
                >
                  <button
                    type="button"
                    className="decision-audit-row-main"
                    onClick={() => toggleAudit(audit)}
                    aria-expanded={expanded}
                  >
                    <div className="decision-audit-row-decision">
                      <strong>
                        {formatLabel(audit.decision_type)}
                      </strong>

                      <span>
                        Audit #{audit.id}
                      </span>
                    </div>

                    <div className="decision-audit-row-entity">
                      <strong>{audit.entity_id}</strong>

                      <span>
                        {formatLabel(audit.entity_type)}
                      </span>
                    </div>

                    <div className="decision-audit-row-date">
                      {formatDate(audit.created_at)}
                    </div>

                    <div>
                      <AuditStatusBadge status={audit.status} />
                    </div>

                    <div className="decision-audit-expand">
                      {expanded ? (
                        <ChevronUp size={18} />
                      ) : (
                        <ChevronDown size={18} />
                      )}
                    </div>
                  </button>

                  {expanded && (
                    <div className="decision-audit-expanded">
                      <AuditDetails audit={audit} />

                      {/* HUMAN REVIEW FORM */}

                      {audit.status === "pending" ? (
                        <div className="decision-audit-review-form">
                          <div className="decision-audit-review-heading">
                            <ShieldCheck size={18} />

                            <div>
                              <h4>Human review</h4>

                              <p>
                                Record a review decision for this
                                recommendation.
                              </p>
                            </div>
                          </div>

                          <label>
                            Reviewer name

                            <input
                              type="text"
                              value={reviewer}
                              onChange={(event) =>
                                setReviewer(event.target.value)
                              }
                              placeholder="Enter reviewer name"
                              maxLength={150}
                            />
                          </label>

                          <label>
                            Review notes

                            <textarea
                              value={reviewNotes}
                              onChange={(event) =>
                                setReviewNotes(event.target.value)
                              }
                              placeholder="Explain the reason for your decision..."
                              rows={3}
                              maxLength={5000}
                            />
                          </label>

                          {reviewError && (
                            <p className="decision-audit-review-error">
                              {reviewError}
                            </p>
                          )}

                          <div className="decision-audit-review-actions">
                            <button
                              type="button"
                              className="decision-audit-approve-button"
                              disabled={reviewingId !== null}
                              onClick={() =>
                                handleReview(audit, "approved")
                              }
                            >
                              <Check size={16} />

                              {reviewingId === audit.id
                                ? "Submitting..."
                                : "Approve"}
                            </button>

                            <button
                              type="button"
                              className="decision-audit-reject-button"
                              disabled={reviewingId !== null}
                              onClick={() =>
                                handleReview(audit, "rejected")
                              }
                            >
                              <ThumbsDown size={16} />
                              Reject
                            </button>

                            <button
                              type="button"
                              className="decision-audit-dismiss-button"
                              disabled={reviewingId !== null}
                              onClick={() =>
                                handleReview(audit, "dismissed")
                              }
                            >
                              <XCircle size={16} />
                              Dismiss
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="decision-audit-reviewed-notice">
                          <CheckCircle2 size={17} />

                          <p>
                            This decision has already been reviewed.
                            Review actions are locked.
                          </p>
                        </div>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        ) : (
          <div className="decision-audit-empty-state">
            <FileSearch size={34} />

            <h3>
              {audits.length === 0
                ? "No decision audits recorded"
                : "No matching audit records"}
            </h3>

            <p>
              {audits.length === 0
                ? "Decision records will appear here when recommendations are submitted for human review."
                : "Try changing your search or status filter."}
            </p>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
              >
                Clear filters
              </button>
            )}
          </div>
        )}
      </section>

      {/* GOVERNANCE NOTE */}

      <section className="decision-audit-footer-note">
        <ShieldCheck size={17} />

        <p>
          Decision audit records provide traceability.
          Approval records the review outcome; it does not
          automatically execute purchase orders, inventory
          transfers or other operational changes.
        </p>
      </section>
    </div>
  );
}
