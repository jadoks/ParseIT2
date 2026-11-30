import Ionicons from "@expo/vector-icons/Ionicons";
import * as DocumentPicker from "expo-document-picker";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useToast } from "./ToastProvider";

// Display helper: "jade lisondra" -> "Jade Lisondra"
const toTitleCase = (value?: string | null): string =>
  String(value ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase()
    .replace(/(^|[\s\-'’.])([a-zà-ÿ])/g, (_m, sep, ch) => sep + ch.toUpperCase());


// ─── Types ───────────────────────────────────────────────────────────────────

type RosterType = "students" | "teachers";
type ToastType = "success" | "error" | "info";

type RosterRecord = {
  userId: string;
  firstName: string;
  lastName: string;
  birthday: string; // YYYY-MM-DD
  registered: boolean;
};

type UploadIssue = { row: string; message: string };

type UploadResult = {
  fileName: string;
  added: number;
  updated: number;
  skipped: number;
  errorCount: number;
  errors: UploadIssue[];
  ignoredLines?: number;
};

type UploadConfig = {
  maxFileSizeBytes: number;
  allowedExtensions: string[];
};

type Props = {
  width: number;
  apiBaseUrl: string;
};

// The server is the source of truth (GET /admin/user-data/config). These are
// only used until that request comes back, or if it fails.
const DEFAULT_CONFIG: UploadConfig = {
  maxFileSizeBytes: 5 * 1024 * 1024,
  allowedExtensions: [".doc", ".docx", ".pdf", ".xls", ".xlsx", ".csv"],
};

const PICKER_MIME_TYPES = [
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "text/csv",
  "text/comma-separated-values",
  "application/csv",
];

const PAGE_SIZE = 20;
const ISSUES_PREVIEW = 10;

// ─── Live polling ────────────────────────────────────────────────────────────
// Every POLL_INTERVAL_MS we ask the server for a tiny count summary. The full
// list is only downloaded when those counts changed (or every FULL_REFRESH_MS
// as a safety net for edits that don't change a count, e.g. a re-upload that
// fixes a name). Polling pauses while the app/tab is in the background.
const POLL_INTERVAL_MS = 5000;
const FULL_REFRESH_MS = 60000;
const OFFLINE_AFTER_FAILURES = 3;
const HIGHLIGHT_MS = 8000; // how long a "just registered" row stays highlighted

// ─── Helpers ─────────────────────────────────────────────────────────────────

function getExtension(fileName: string): string {
  const match = /\.[a-z0-9]+$/i.exec(fileName || "");
  return match ? match[0].toLowerCase() : "";
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    const mb = bytes / (1024 * 1024);
    return `${Number.isInteger(mb) ? mb : mb.toFixed(1)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** YYYY-MM-DD -> MM/DD/YYYY (the format used on the Register screen). */
function formatBirthday(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || "");
  return match ? `${match[2]}/${match[3]}/${match[1]}` : iso || "—";
}

function formatExtensionList(extensions: string[]): string {
  return extensions.map((e) => e.replace(".", "").toUpperCase()).join(", ");
}

/** Cheap change detector so identical poll results never trigger a re-render. */
function listSignature(list: RosterRecord[]): string {
  return list
    .map((r) => `${r.userId}|${r.registered ? 1 : 0}|${r.firstName}|${r.lastName}|${r.birthday}`)
    .join("\n");
}

async function readJson(response: Response): Promise<any> {
  try {
    return await response.json();
  } catch {
    return {};
  }
}

// ─── One list (students or teachers) ─────────────────────────────────────────

type RosterCardProps = {
  type: RosterType;
  title: string;
  singular: string;
  addLabel: string;
  icon: keyof typeof Ionicons.glyphMap;
  records: RosterRecord[];
  loading: boolean;
  isUploading: boolean;
  uploadLocked: boolean;
  result: UploadResult | null;
  isWide: boolean;
  isMobile: boolean;
  highlightIds: Record<string, boolean>;
  onAdd: () => void;
  onDelete: (record: RosterRecord) => void;
};

function getInitials(first?: string, last?: string): string {
  const a = String(first ?? "").trim().charAt(0);
  const b = String(last ?? "").trim().charAt(0);
  return (a + b).toUpperCase() || "?";
}

function RosterCard({
  title,
  singular,
  addLabel,
  icon,
  records,
  loading,
  isUploading,
  uploadLocked,
  result,
  isWide,
  isMobile,
  highlightIds,
  onAdd,
  onDelete,
}: RosterCardProps) {
  const [search, setSearch] = useState("");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [showAllIssues, setShowAllIssues] = useState(false);
  const [statusFilter, setStatusFilter] = useState<"all" | "registered" | "pending">("all");

  const query = search.trim().toLowerCase();
  // Registered / Not registered filter, applied before the search.
  const byStatus =
    statusFilter === "registered"
      ? records.filter((r) => r.registered)
      : statusFilter === "pending"
      ? records.filter((r) => !r.registered)
      : records;
  const filtered = query
    ? byStatus.filter(
        (r) =>
          r.userId.toLowerCase().includes(query) ||
          `${r.firstName} ${r.lastName}`.toLowerCase().includes(query) ||
          `${r.lastName} ${r.firstName}`.toLowerCase().includes(query)
      )
    : byStatus;
  const visible = filtered.slice(0, visibleCount);
  const registeredCount = records.filter((r) => r.registered).length;
  const pendingCount = records.length - registeredCount;
  const percent = records.length ? Math.round((registeredCount / records.length) * 100) : 0;

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [query, statusFilter]);

  useEffect(() => {
    setShowAllIssues(false);
  }, [result]);

  const issues = result?.errors || [];
  const shownIssues = showAllIssues ? issues : issues.slice(0, ISSUES_PREVIEW);

  // ── Left / top pane: summary + upload ──────────────────────────────────────
  const uploadPane = (
    <View style={[styles.uploadPane, isWide && styles.uploadPaneWide]}>
      <View style={styles.cardHeader}>
        <View style={styles.cardIconBox}>
          <Ionicons name={icon} size={22} color="#8B0000" />
        </View>
        <View style={styles.cardHeaderText}>
          <Text style={styles.cardTitle}>{title}</Text>
          <Text style={styles.cardSubtitle}>
            {loading ? "Loading list..." : `Official ${singular} list`}
          </Text>
        </View>
      </View>

      <View style={styles.statsRow}>
        <View style={styles.statTile}>
          <Text style={styles.statValue}>{loading ? "–" : records.length}</Text>
          <Text style={styles.statLabel}>On list</Text>
        </View>
        <View style={[styles.statTile, styles.statTileGood]}>
          <Text style={[styles.statValue, styles.statValueGood]}>{loading ? "–" : registeredCount}</Text>
          <Text style={[styles.statLabel, styles.statLabelGood]}>Registered</Text>
        </View>
        <View style={[styles.statTile, styles.statTileWarn]}>
          <Text style={[styles.statValue, styles.statValueWarn]}>{loading ? "–" : pendingCount}</Text>
          <Text style={[styles.statLabel, styles.statLabelWarn]}>Pending</Text>
        </View>
      </View>

      {!loading && records.length > 0 && (
        <View style={styles.progressWrap}>
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${percent}%` }]} />
          </View>
          <Text style={styles.progressText}>{percent}% have registered</Text>
        </View>
      )}

      <TouchableOpacity
        style={[styles.primaryButton, uploadLocked && styles.primaryButtonDisabled]}
        onPress={onAdd}
        disabled={uploadLocked}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityLabel={addLabel}
      >
        {isUploading ? (
          <>
            <ActivityIndicator size="small" color="#FFFFFF" />
            <Text style={styles.primaryButtonText}>Uploading...</Text>
          </>
        ) : (
          <>
            <Ionicons name="cloud-upload-outline" size={19} color="#FFFFFF" />
            <Text style={styles.primaryButtonText}>{addLabel}</Text>
          </>
        )}
      </TouchableOpacity>

      {result && (
        <View style={styles.resultBox}>
          <View style={styles.resultFileRow}>
            <Ionicons name="document-text-outline" size={16} color="#7A4A4A" />
            <Text style={styles.resultFile} numberOfLines={1}>
              {result.fileName}
            </Text>
          </View>
          <View style={styles.resultChips}>
            <View style={[styles.resultChip, styles.resultChipGood]}>
              <Text style={[styles.resultChipText, styles.resultChipTextGood]}>
                {result.added} added
              </Text>
            </View>
            <View style={styles.resultChip}>
              <Text style={styles.resultChipText}>{result.updated} updated</Text>
            </View>
            {result.skipped > 0 && (
              <View style={[styles.resultChip, styles.resultChipWarn]}>
                <Text style={[styles.resultChipText, styles.resultChipTextWarn]}>
                  {result.skipped} skipped
                </Text>
              </View>
            )}
          </View>

          {!!result.ignoredLines && result.ignoredLines > 0 && (
            <Text style={styles.resultNote}>
              {result.ignoredLines} line{result.ignoredLines > 1 ? "s" : ""} without a
              birthday were ignored (titles, headings, page numbers).
            </Text>
          )}

          {issues.length > 0 && (
            <View style={styles.issuesBox}>
              <View style={styles.issuesTitleRow}>
                <Ionicons name="alert-circle-outline" size={16} color="#8A5200" />
                <Text style={styles.issuesTitle}>Fix these rows and upload again</Text>
              </View>
              {shownIssues.map((issue, index) => (
                <Text key={`${issue.row}-${index}`} style={styles.issueText}>
                  {issue.row}: {issue.message}
                </Text>
              ))}
              {result.errorCount > shownIssues.length && !showAllIssues && (
                <TouchableOpacity onPress={() => setShowAllIssues(true)} activeOpacity={0.8}>
                  <Text style={styles.linkText}>
                    Show all {issues.length}
                    {result.errorCount > issues.length
                      ? ` (of ${result.errorCount} issues)`
                      : ""}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          )}
        </View>
      )}
    </View>
  );

  // ── Right / bottom pane: search, filters, list ─────────────────────────────
  const listPane = (
    <View style={[styles.listPane, isWide && styles.listPaneWide]}>
      <View style={styles.searchWrap}>
        <Ionicons name="search-outline" size={18} color="#A07C7C" />
        <TextInput
          style={styles.searchInput}
          value={search}
          onChangeText={setSearch}
          placeholder={`Search ${title.toLowerCase()} by name or ID`}
          placeholderTextColor="#B79A9A"
          autoCapitalize="none"
          autoCorrect={false}
        />
        {search.length > 0 && (
          <TouchableOpacity onPress={() => setSearch("")} hitSlop={8}>
            <Ionicons name="close-circle" size={18} color="#A07C7C" />
          </TouchableOpacity>
        )}
      </View>

      {!loading && records.length > 0 && (
        <View style={styles.filterRow}>
          {(
            [
              ["all", "All", records.length],
              ["registered", "Registered", registeredCount],
              ["pending", "Not registered", pendingCount],
            ] as const
          ).map(([key, label, count]) => {
            const active = statusFilter === key;
            return (
              <TouchableOpacity
                key={key}
                style={[styles.filterChip, active && styles.filterChipActive]}
                onPress={() => setStatusFilter(key)}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
              >
                <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>{label}</Text>
                <Text style={[styles.filterChipCount, active && styles.filterChipCountActive]}>{count}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      )}

      {loading ? (
        <View style={styles.emptyBox}>
          <ActivityIndicator color="#8B0000" />
        </View>
      ) : records.length === 0 ? (
        <View style={styles.emptyBox}>
          <View style={styles.emptyIconCircle}>
            <Ionicons name="document-text-outline" size={28} color="#B88A8A" />
          </View>
          <Text style={styles.emptyTitle}>No {title.toLowerCase()} on the list yet</Text>
          <Text style={styles.emptyText}>
            Choose {addLabel} to upload your {singular} list. Nobody can register as a{" "}
            {singular} until they appear here.
          </Text>
        </View>
      ) : filtered.length === 0 ? (
        <View style={styles.emptyBox}>
          <View style={styles.emptyIconCircle}>
            <Ionicons name="search-outline" size={26} color="#B88A8A" />
          </View>
          <Text style={styles.emptyText}>
            {query
              ? `No match for "${search.trim()}".`
              : statusFilter === "pending"
              ? "Everyone on this list has registered."
              : "Nobody on this list has registered yet."}
          </Text>
        </View>
      ) : (
        <View style={styles.listBox}>
          {!isMobile && (
            <View style={styles.tableHeader}>
              <View style={styles.avatarSpacer} />
              <Text style={[styles.tableHeadText, styles.colName]}>Name</Text>
              <Text style={[styles.tableHeadText, styles.colBirthday]}>Birthday</Text>
              <Text style={[styles.tableHeadText, styles.colStatus]}>Status</Text>
              <View style={styles.deleteSpacer} />
            </View>
          )}

          {visible.map((record, index) => {
            const fresh = record.registered && !!highlightIds[record.userId];
            const statusText = record.registered
              ? fresh
                ? "Registered · just now"
                : "Registered"
              : "Not registered";

            const statusChip = (
              <View
                style={[
                  styles.statusChip,
                  record.registered && styles.statusChipDone,
                  fresh && styles.statusChipFresh,
                ]}
              >
                <View
                  style={[styles.statusDot, record.registered && styles.statusDotDone]}
                />
                <Text
                  style={[styles.statusChipText, record.registered && styles.statusChipTextDone]}
                >
                  {statusText}
                </Text>
              </View>
            );

            return (
              <View
                key={record.userId}
                style={[
                  styles.recordRow,
                  index === visible.length - 1 && styles.recordRowLast,
                  fresh && styles.recordRowFresh,
                ]}
              >
                <View style={[styles.avatar, record.registered && styles.avatarDone]}>
                  <Text style={[styles.avatarText, record.registered && styles.avatarTextDone]}>
                    {getInitials(record.firstName, record.lastName)}
                  </Text>
                </View>

                {isMobile ? (
                  <View style={styles.recordBody}>
                    <Text style={styles.recordName} numberOfLines={1}>
                      {toTitleCase(record.lastName)}, {toTitleCase(record.firstName)}
                    </Text>
                    <Text style={styles.recordMeta} numberOfLines={1}>
                      ID {record.userId}  ·  Born {formatBirthday(record.birthday)}
                    </Text>
                    <View style={styles.statusWrapMobile}>{statusChip}</View>
                  </View>
                ) : (
                  <>
                    <View style={[styles.colName, styles.recordBodyCol]}>
                      <Text style={styles.recordName} numberOfLines={1}>
                        {toTitleCase(record.lastName)}, {toTitleCase(record.firstName)}
                      </Text>
                      <Text style={styles.recordMeta} numberOfLines={1}>
                        ID {record.userId}
                      </Text>
                    </View>
                    <Text style={[styles.recordCell, styles.colBirthday]} numberOfLines={1}>
                      {formatBirthday(record.birthday)}
                    </Text>
                    <View style={[styles.colStatus, styles.statusCol]}>{statusChip}</View>
                  </>
                )}

                <TouchableOpacity
                  style={styles.deleteButton}
                  onPress={() => onDelete(record)}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel={`Remove ${toTitleCase(`${record.firstName} ${record.lastName}`)} from the list`}
                >
                  <Ionicons name="trash-outline" size={18} color="#8B0000" />
                </TouchableOpacity>
              </View>
            );
          })}

          {filtered.length > visible.length && (
            <TouchableOpacity
              style={styles.showMoreButton}
              onPress={() => setVisibleCount((c) => c + PAGE_SIZE)}
              activeOpacity={0.85}
            >
              <Text style={styles.showMoreText}>
                Show {Math.min(PAGE_SIZE, filtered.length - visible.length)} more (
                {filtered.length - visible.length} remaining)
              </Text>
              <Ionicons name="chevron-down" size={15} color="#7A4A4A" />
            </TouchableOpacity>
          )}
        </View>
      )}
    </View>
  );

  return (
    <View
      style={[
        styles.card,
        isMobile && styles.cardMobile,
        isWide && styles.cardWide,
      ]}
    >
      {uploadPane}
      {listPane}
    </View>
  );
}


// ─── Screen ──────────────────────────────────────────────────────────────────

export default function ManageUserData({ width, apiBaseUrl }: Props) {
  const isMobile = width < 768;
  const isWide = width >= 1100;

  // One list at a time: Students | Teachers. Both stay mounted, so each keeps its own search
  // text, "show more" position and last upload result when you switch back and forth.
  const [activeTab, setActiveTab] = useState<RosterType>("students");
  const [showGuide, setShowGuide] = useState(false);

  const [config, setConfig] = useState<UploadConfig>(DEFAULT_CONFIG);
  const [records, setRecords] = useState<Record<RosterType, RosterRecord[]>>({
    students: [],
    teachers: [],
  });
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState<RosterType | null>(null);
  const [results, setResults] = useState<Record<RosterType, UploadResult | null>>({
    students: null,
    teachers: null,
  });
  const [deleteTarget, setDeleteTarget] = useState<{
    type: RosterType;
    record: RosterRecord;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);
  // ✅ Shared toast — one persistent <Toast> lives in App.tsx (ToastProvider).
  const { showToast: showSharedToast } = useToast();
  const showToast = useCallback(
    (message: string, type: ToastType = "success") => showSharedToast(message, type),
    [showSharedToast]
  );

  // Live-polling bookkeeping (refs so the interval never sees stale values).
  const recordsRef = useRef<Record<RosterType, RosterRecord[]>>({ students: [], teachers: [] });
  const busyRef = useRef(false); // an upload/delete is running: don't poll over it
  const mutationVersion = useRef(0); // bumped after every upload/delete
  const inFlightRef = useRef(false);
  const failuresRef = useRef(0);
  const lastFullAtRef = useRef(0);
  const lastSummaryRef = useRef<Record<RosterType, string | null>>({
    students: null,
    teachers: null,
  });
  const highlightTimers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const [liveState, setLiveState] = useState<"live" | "offline">("live");
  const [justRegistered, setJustRegistered] = useState<Record<string, boolean>>({});

  const request = useCallback(
    (path: string, init: RequestInit = {}) =>
      // Same session-cookie auth the rest of the admin app uses.
      fetch(`${apiBaseUrl}${path}`, { credentials: "include", ...init }),
    [apiBaseUrl]
  );

  const fetchList = useCallback(
    async (type: RosterType): Promise<RosterRecord[]> => {
      const response = await request(`/admin/user-data/${type}`);
      const body = await readJson(response);
      if (!response.ok) throw new Error(body?.error || "Could not load the list.");
      return body.records || [];
    },
    [request]
  );

  /**
   * Commits a list to state only if it actually changed. With `announce`, rows
   * that flipped Not registered -> Registered get highlighted and toasted.
   */
  const applyRecords = useCallback(
    (type: RosterType, next: RosterRecord[], announce: boolean) => {
      const prev = recordsRef.current[type];
      if (listSignature(prev) === listSignature(next)) return;

      if (announce) {
        const wasRegistered = new Map(prev.map((r) => [r.userId, r.registered]));
        const newly = next.filter((r) => r.registered && wasRegistered.get(r.userId) === false);
        if (newly.length) {
          const ids = newly.map((r) => r.userId);
          setJustRegistered((cur) => {
            const copy = { ...cur };
            ids.forEach((id) => (copy[id] = true));
            return copy;
          });
          highlightTimers.current.push(
            setTimeout(() => {
              setJustRegistered((cur) => {
                const copy = { ...cur };
                ids.forEach((id) => delete copy[id]);
                return copy;
              });
            }, HIGHLIGHT_MS)
          );

          const first = toTitleCase(`${newly[0].firstName} ${newly[0].lastName}`);
          showToast(
            newly.length === 1
              ? `${first} just registered.`
              : `${first} and ${newly.length - 1} other${newly.length > 2 ? "s" : ""} just registered.`,
            "success"
          );
        }
      }

      recordsRef.current = { ...recordsRef.current, [type]: next };
      setRecords(recordsRef.current);
    },
    [showToast]
  );

  const loadList = useCallback(
    async (type: RosterType) => {
      applyRecords(type, await fetchList(type), false);
    },
    [fetchList, applyRecords]
  );

  useEffect(() => {
    let cancelled = false;

    (async () => {
      setLoading(true);
      try {
        const configResponse = await request("/admin/user-data/config");
        if (configResponse.ok) {
          const body = await readJson(configResponse);
          if (!cancelled && body?.maxFileSizeBytes && Array.isArray(body?.allowedExtensions)) {
            setConfig({
              maxFileSizeBytes: body.maxFileSizeBytes,
              allowedExtensions: body.allowedExtensions,
            });
          }
        }
        await Promise.all([loadList("students"), loadList("teachers")]);
      } catch (error: any) {
        if (!cancelled) {
          showToast(error?.message || "Failed to load user data.", "error");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [request, loadList]);

  const pollOnce = useCallback(
    async (force = false) => {
      if (inFlightRef.current || busyRef.current) return;
      inFlightRef.current = true;
      const versionAtStart = mutationVersion.current;

      try {
        const response = await request("/admin/user-data/summary");
        const body = await readJson(response);
        if (!response.ok) throw new Error(body?.error || "Live update failed.");

        const now = Date.now();
        const stale = now - lastFullAtRef.current >= FULL_REFRESH_MS;
        const types: RosterType[] = ["students", "teachers"];
        const changed = types.filter(
          (t) => force || stale || JSON.stringify(body[t]) !== lastSummaryRef.current[t]
        );

        if (changed.length) {
          const lists = await Promise.all(changed.map((t) => fetchList(t)));
          // An upload/delete finished while we were fetching: this data may be
          // older than what's on screen. Drop it; the next tick re-syncs.
          if (busyRef.current || versionAtStart !== mutationVersion.current) return;
          changed.forEach((t, i) => {
            applyRecords(t, lists[i], true);
            lastSummaryRef.current[t] = JSON.stringify(body[t]);
          });
          if (stale || force) lastFullAtRef.current = now;
        }

        failuresRef.current = 0;
        setLiveState("live"); // no-op re-render when already "live"
      } catch {
        failuresRef.current += 1;
        if (failuresRef.current >= OFFLINE_AFTER_FAILURES) setLiveState("offline");
      } finally {
        inFlightRef.current = false;
      }
    },
    [request, fetchList, applyRecords]
  );

  useEffect(() => {
    if (loading) return; // wait for the first full load

    lastFullAtRef.current = Date.now();
    const tick = () => {
      if (AppState.currentState === "active") pollOnce();
    };
    const timer = setInterval(tick, POLL_INTERVAL_MS);
    // Catch up immediately when the tab/app comes back to the foreground.
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") pollOnce();
    });

    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [loading, pollOnce]);

  useEffect(
    () => () => {
      highlightTimers.current.forEach(clearTimeout);
    },
    []
  );

  const handleAdd = async (type: RosterType) => {
    if (uploading) return;

    let picked: DocumentPicker.DocumentPickerResult;
    try {
      picked = await DocumentPicker.getDocumentAsync({
        type: PICKER_MIME_TYPES,
        multiple: false,
        copyToCacheDirectory: true,
      });
    } catch {
      showToast("Failed to open file picker.", "error");
      return;
    }

    if (picked.canceled || !picked.assets?.length) return;
    const asset = picked.assets[0];

    // Check on the device first so a wrong file fails instantly. The server
    // enforces the same rules again — this is only for a faster message.
    const extension = getExtension(asset.name);
    if (!config.allowedExtensions.includes(extension)) {
      showToast(
        `${extension ? extension.toUpperCase() : "That"} files aren't accepted. Choose a ${formatExtensionList(
          config.allowedExtensions
        )} file.`,
        "error"
      );
      return;
    }
    if (typeof asset.size === "number" && asset.size > config.maxFileSizeBytes) {
      showToast(
        `That file is ${formatBytes(asset.size)}. The limit is ${formatBytes(
          config.maxFileSizeBytes
        )}. Split the list into smaller files.`,
        "error"
      );
      return;
    }

    setUploading(type);
    busyRef.current = true;
    try {
      const form = new FormData();
      if (Platform.OS === "web") {
        const blob: Blob = (asset as any).file ?? (await (await fetch(asset.uri)).blob());
        (form as any).append("file", blob, asset.name);
      } else {
        form.append("file", {
          uri: asset.uri,
          name: asset.name,
          type: asset.mimeType || "application/octet-stream",
        } as any);
      }

      // No Content-Type header: fetch adds the multipart boundary itself.
      const response = await request(`/admin/user-data/${type}/upload`, {
        method: "POST",
        body: form,
      });
      const body = await readJson(response);

      if (!response.ok) {
        // Even a rejected file can carry row-level detail (e.g. "no valid rows").
        if (Array.isArray(body?.errors) && body.errors.length) {
          setResults((prev) => ({
            ...prev,
            [type]: {
              fileName: asset.name,
              added: 0,
              updated: 0,
              skipped: body.errorCount ?? body.errors.length,
              errorCount: body.errorCount ?? body.errors.length,
              errors: body.errors,
            },
          }));
        }
        throw new Error(
          body?.error ||
            (response.status === 413
              ? `That file is too large. The limit is ${formatBytes(config.maxFileSizeBytes)}.`
              : "Upload failed.")
        );
      }

      setResults((prev) => ({ ...prev, [type]: body as UploadResult }));
      await loadList(type);

      const saved = (body.added || 0) + (body.updated || 0);
      showToast(
        body.skipped > 0
          ? `Saved ${saved} ${type}. ${body.skipped} row${body.skipped > 1 ? "s were" : " was"} skipped.`
          : `Saved ${saved} ${type}.`,
        body.skipped > 0 ? "info" : "success"
      );
    } catch (error: any) {
      showToast(error?.message || "Upload failed.", "error");
    } finally {
      busyRef.current = false;
      mutationVersion.current += 1;
      setUploading(null);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    const { type, record } = deleteTarget;

    setDeleting(true);
    busyRef.current = true;
    try {
      const response = await request(
        `/admin/user-data/${type}/${encodeURIComponent(record.userId)}`,
        { method: "DELETE" }
      );
      const body = await readJson(response);
      if (!response.ok) throw new Error(body?.error || "Could not remove that record.");

      applyRecords(
        type,
        recordsRef.current[type].filter((r) => r.userId !== record.userId),
        false
      );
      showToast(`Removed ${toTitleCase(`${record.firstName} ${record.lastName}`)} from the list.`);
      setDeleteTarget(null);
    } catch (error: any) {
      showToast(error?.message || "Could not remove that record.", "error");
    } finally {
      busyRef.current = false;
      mutationVersion.current += 1;
      setDeleting(false);
    }
  };

  const maxSizeLabel = formatBytes(config.maxFileSizeBytes);
  const typesLabel = formatExtensionList(config.allowedExtensions);


  return (
    <View style={styles.screen}>
      {/* ── Header ── */}
      <View style={styles.headerRow}>
        <View style={styles.headerIconBox}>
          <Ionicons name="people-outline" size={isMobile ? 22 : 26} color="#FFFFFF" />
        </View>
        <View style={styles.headerTextWrap}>
          <View style={styles.titleRow}>
            <Text style={[styles.pageTitle, isMobile && styles.pageTitleMobile]}>
              User Data Management
            </Text>
            {!loading && (
              <View style={[styles.livePill, liveState === "offline" && styles.livePillOffline]}>
                <View style={[styles.liveDot, liveState === "offline" && styles.liveDotOffline]} />
                <Text style={[styles.liveText, liveState === "offline" && styles.liveTextOffline]}>
                  {liveState === "live" ? "Live" : "Reconnecting..."}
                </Text>
              </View>
            )}
          </View>
          <Text style={styles.pageSubtitle}>
            Upload the official student and teacher lists. Only people on these lists can create an
            account.
          </Text>
        </View>
      </View>

      {/* ── Upload guidelines ── */}
      <View style={[styles.rulesBox, isMobile && styles.rulesBoxMobile]}>
        <View style={styles.rulesGrid}>
          <View style={[styles.ruleTile, isMobile && styles.ruleTileMobile]}>
            <View style={styles.ruleIconBox}>
              <Ionicons name="list-outline" size={18} color="#8B0000" />
            </View>
            <Text style={styles.ruleText}>
              <Text style={styles.ruleStrong}>Columns{"\n"}</Text>
              First Name, Last Name, User ID, Birthday
            </Text>
          </View>
          <View style={[styles.ruleTile, isMobile && styles.ruleTileMobile]}>
            <View style={styles.ruleIconBox}>
              <Ionicons name="document-attach-outline" size={18} color="#8B0000" />
            </View>
            <Text style={styles.ruleText}>
              <Text style={styles.ruleStrong}>Accepted files{"\n"}</Text>
              {typesLabel}, up to {maxSizeLabel}
            </Text>
          </View>
          {showGuide && (
            <>
              <View style={[styles.ruleTile, isMobile && styles.ruleTileMobile]}>
                <View style={styles.ruleIconBox}>
                  <Ionicons name="shield-checkmark-outline" size={18} color="#8B0000" />
                </View>
                <Text style={styles.ruleText}>
                  <Text style={styles.ruleStrong}>At sign-up{"\n"}</Text>
                  The User ID, name, and birthday must match the list, or the account is not
                  created.
                </Text>
              </View>
              <View style={[styles.ruleTile, isMobile && styles.ruleTileMobile]}>
                <View style={styles.ruleIconBox}>
                  <Ionicons name="bulb-outline" size={18} color="#8B0000" />
                </View>
                <Text style={styles.ruleText}>
                  <Text style={styles.ruleStrong}>Tip{"\n"}</Text>
                  Excel or CSV files are read most reliably. PDF and Word files work best when the
                  list is a table.
                </Text>
              </View>
            </>
          )}
        </View>
        <TouchableOpacity
          style={styles.guideToggle}
          onPress={() => setShowGuide((v) => !v)}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityState={{ expanded: showGuide }}
        >
          <Text style={styles.guideToggleText}>{showGuide ? "Show less" : "More tips"}</Text>
          <Ionicons name={showGuide ? "chevron-up" : "chevron-down"} size={15} color="#8B0000" />
        </TouchableOpacity>
      </View>

      {/* ── Tabs ── */}
      <View style={[styles.tabBar, isMobile && styles.tabBarMobile]} accessibilityRole="tablist">
        {(
          [
            ["students", "Students", "school-outline"],
            ["teachers", "Teachers", "person-outline"],
          ] as const
        ).map(([key, label, icon]) => {
          const active = activeTab === key;
          return (
            <TouchableOpacity
              key={key}
              style={[styles.tabItem, isMobile && styles.tabItemMobile, active && styles.tabItemActive]}
              onPress={() => setActiveTab(key)}
              activeOpacity={0.85}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
            >
              <Ionicons name={icon} size={17} color={active ? "#FFFFFF" : "#7A4A4A"} />
              <Text style={[styles.tabText, active && styles.tabTextActive]}>{label}</Text>
              {uploading === key ? (
                <ActivityIndicator size="small" color={active ? "#FFFFFF" : "#8B0000"} />
              ) : (
                <View style={[styles.tabCount, active && styles.tabCountActive]}>
                  <Text style={[styles.tabCountText, active && styles.tabCountTextActive]}>
                    {loading ? "…" : records[key].length}
                  </Text>
                </View>
              )}
            </TouchableOpacity>
          );
        })}
      </View>

      {/* ── Panels (both stay mounted so each keeps its own state) ── */}
      <View style={styles.panelWrap}>
        <View style={activeTab === "students" ? undefined : styles.hiddenPanel}>
          <RosterCard
            type="students"
            title="Students"
            singular="student"
            addLabel="Add Student Data"
            icon="school-outline"
            records={records.students}
            loading={loading}
            isUploading={uploading === "students"}
            uploadLocked={uploading !== null}
            result={results.students}
            isWide={isWide}
            isMobile={isMobile}
            highlightIds={justRegistered}
            onAdd={() => handleAdd("students")}
            onDelete={(record) => setDeleteTarget({ type: "students", record })}
          />
        </View>
        <View style={activeTab === "teachers" ? undefined : styles.hiddenPanel}>
          <RosterCard
            type="teachers"
            title="Teachers"
            singular="teacher"
            addLabel="Add Teacher Data"
            icon="person-outline"
            records={records.teachers}
            loading={loading}
            isUploading={uploading === "teachers"}
            uploadLocked={uploading !== null}
            result={results.teachers}
            isWide={isWide}
            isMobile={isMobile}
            highlightIds={justRegistered}
            onAdd={() => handleAdd("teachers")}
            onDelete={(record) => setDeleteTarget({ type: "teachers", record })}
          />
        </View>
      </View>

      {/* ── Delete confirmation ── */}
      <Modal
        visible={deleteTarget !== null}
        animationType="fade"
        transparent
        onRequestClose={() => !deleting && setDeleteTarget(null)}
      >
        <View style={[styles.modalOverlay, isMobile && styles.modalOverlayMobile]}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => !deleting && setDeleteTarget(null)}
          />
          <View style={[styles.modalCard, isMobile && styles.modalCardMobile]}>
            <View style={styles.modalHeader}>
              <View style={styles.modalIconBox}>
                <Ionicons name="trash-outline" size={22} color="#8B0000" />
              </View>
              <View style={styles.modalHeaderText}>
                <Text style={styles.modalTitle}>Remove from list</Text>
                <Text style={styles.modalSubtitle}>This action cannot be undone</Text>
              </View>
            </View>
            <View style={styles.modalContent}>
              <Text style={styles.modalMessage}>
                Remove {toTitleCase(`${deleteTarget?.record.firstName ?? ""} ${deleteTarget?.record.lastName ?? ""}`)} (ID{" "}
                {deleteTarget?.record.userId}) from the {deleteTarget?.type === "teachers" ? "teacher" : "student"}{" "}
                list?{" "}
                {deleteTarget?.type === "teachers"
                  ? "This also permanently deletes their account and personal data (class memberships, messages, comments, posts). Classes they teach are kept. This cannot be undone."
                  : "This also permanently deletes their account and everything tied to it (joined classes, submissions, uploaded grades and files, messages). This cannot be undone."}
              </Text>
            </View>
            <View style={[styles.modalFooter, isMobile && styles.modalFooterMobile]}>
              <TouchableOpacity
                style={[styles.modalSecondaryButton, isMobile && styles.modalButtonMobile]}
                onPress={() => setDeleteTarget(null)}
                disabled={deleting}
                activeOpacity={0.85}
              >
                <Text style={styles.modalSecondaryButtonText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalDangerButton, isMobile && styles.modalButtonMobile]}
                onPress={confirmDelete}
                disabled={deleting}
                activeOpacity={0.85}
              >
                {deleting ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.modalDangerButtonText}>Remove</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

// ─── Styles (same palette as the other admin screens) ────────────────────────

const cardShadow = Platform.select({
  web: { boxShadow: "0 2px 12px rgba(139, 0, 0, 0.06)" } as any,
  default: {
    shadowColor: "#8B0000",
    shadowOpacity: 0.06,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
});

const styles = StyleSheet.create({
  screen: {
    width: "100%",
  },

  // Header
  headerRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginBottom: 18,
  },
  headerIconBox: {
    width: 52,
    height: 52,
    borderRadius: 18,
    backgroundColor: "#8B0000",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 14,
  },
  headerTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    marginBottom: 4,
    gap: 10,
  },
  pageTitle: {
    fontSize: 26,
    fontWeight: "800",
    color: "#2B1111",
  },
  pageTitleMobile: {
    fontSize: 21,
  },
  livePill: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: "#E4F3E8",
  },
  livePillOffline: {
    backgroundColor: "#FBE9D0",
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: "#1E9B4F",
    marginRight: 6,
  },
  liveDotOffline: {
    backgroundColor: "#D98A1F",
  },
  liveText: {
    fontSize: 12,
    fontWeight: "800",
    color: "#1E6B3A",
  },
  liveTextOffline: {
    color: "#8A5200",
  },
  pageSubtitle: {
    fontSize: 14,
    lineHeight: 21,
    color: "#8A6F6F",
    maxWidth: 640,
  },

  // Guidelines
  rulesBox: {
    backgroundColor: "#FAF5F5",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#EBD4D4",
    padding: 14,
    marginBottom: 20,
  },
  rulesBoxMobile: {
    padding: 12,
    borderRadius: 18,
  },
  rulesGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
  },
  ruleTile: {
    flexGrow: 1,
    flexBasis: 260,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "flex-start",
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#F0DEDE",
    padding: 12,
  },
  ruleTileMobile: {
    flexBasis: "100%",
  },
  ruleIconBox: {
    width: 34,
    height: 34,
    borderRadius: 11,
    backgroundColor: "#F1E0E0",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },
  ruleText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 19,
    color: "#7A4A4A",
  },
  ruleStrong: {
    fontWeight: "800",
    color: "#2B1111",
    fontSize: 14,
  },
  guideToggle: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 6,
    marginTop: 10,
    paddingVertical: 4,
    paddingHorizontal: 4,
  },
  guideToggleText: { fontSize: 13, fontWeight: "700", color: "#8B0000" },

  // Tabs
  tabBar: {
    flexDirection: "row",
    alignSelf: "flex-start",
    backgroundColor: "#F3E9E9",
    borderRadius: 16,
    padding: 4,
    gap: 4,
    marginBottom: 16,
  },
  tabBarMobile: { alignSelf: "stretch" },
  tabItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 12,
  },
  tabItemMobile: { flex: 1, justifyContent: "center", paddingHorizontal: 10 },
  tabItemActive: { backgroundColor: "#8B0000" },
  tabText: { fontSize: 14, fontWeight: "700", color: "#7A4A4A" },
  tabTextActive: { color: "#FFFFFF" },
  tabCount: {
    minWidth: 24,
    height: 22,
    paddingHorizontal: 7,
    borderRadius: 11,
    backgroundColor: "rgba(139,0,0,0.10)",
    alignItems: "center",
    justifyContent: "center",
  },
  tabCountActive: { backgroundColor: "rgba(255,255,255,0.22)" },
  tabCountText: { fontSize: 12, fontWeight: "800", color: "#8B0000" },
  tabCountTextActive: { color: "#FFFFFF" },
  panelWrap: { width: "100%", maxWidth: 1240 },
  hiddenPanel: { display: "none" },

  // Card (stacked on phone/tablet, two panes on desktop)
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 24,
    borderWidth: 1,
    borderColor: "#EBD4D4",
    padding: 20,
    marginBottom: 20,
    ...(cardShadow as object),
  },
  cardMobile: {
    padding: 14,
    borderRadius: 20,
  },
  cardWide: {
    flexDirection: "row",
    alignItems: "flex-start",
    padding: 22,
  },

  // Upload / summary pane
  uploadPane: {
    marginBottom: 18,
  },
  uploadPaneWide: {
    width: 340,
    marginBottom: 0,
    marginRight: 22,
    backgroundColor: "#FAF5F5",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#F0DEDE",
    padding: 18,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 16,
  },
  cardIconBox: {
    width: 48,
    height: 48,
    borderRadius: 16,
    backgroundColor: "#F1E0E0",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 14,
  },
  cardHeaderText: {
    flex: 1,
    minWidth: 0,
  },
  cardTitle: {
    fontSize: 20,
    fontWeight: "800",
    color: "#2B1111",
  },
  cardSubtitle: {
    fontSize: 13,
    color: "#8A6F6F",
    marginTop: 2,
  },

  statsRow: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 12,
  },
  statTile: {
    flex: 1,
    minWidth: 0,
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 8,
    alignItems: "center",
    backgroundColor: "#F3E9E9",
  },
  statTileGood: { backgroundColor: "#E4F3E8" },
  statTileWarn: { backgroundColor: "#FBE9D0" },
  statValue: { fontSize: 22, fontWeight: "800", color: "#2B1111" },
  statValueGood: { color: "#1E6B3A" },
  statValueWarn: { color: "#8A5200" },
  statLabel: { fontSize: 11, fontWeight: "700", color: "#8A6F6F", marginTop: 2 },
  statLabelGood: { color: "#1E6B3A" },
  statLabelWarn: { color: "#8A5200" },

  progressWrap: {
    marginBottom: 16,
  },
  progressTrack: {
    height: 8,
    borderRadius: 4,
    backgroundColor: "#EBD4D4",
    overflow: "hidden",
  },
  progressFill: {
    height: 8,
    borderRadius: 4,
    backgroundColor: "#1E9B4F",
  },
  progressText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#8A6F6F",
    marginTop: 6,
  },

  primaryButton: {
    height: 50,
    borderRadius: 14,
    backgroundColor: "#8B0000",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
  primaryButtonDisabled: {
    opacity: 0.6,
  },
  primaryButtonText: {
    fontSize: 15,
    fontWeight: "800",
    color: "#FFFFFF",
    marginLeft: 8,
  },

  resultBox: {
    marginTop: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#EBD4D4",
    backgroundColor: "#FFFFFF",
    padding: 14,
  },
  resultFileRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 10,
  },
  resultFile: {
    flex: 1,
    fontSize: 13,
    fontWeight: "700",
    color: "#2B1111",
  },
  resultChips: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  resultChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: "#F1E0E0",
  },
  resultChipGood: {
    backgroundColor: "#E4F3E8",
  },
  resultChipWarn: {
    backgroundColor: "#FBE9D0",
  },
  resultChipText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#7A4A4A",
  },
  resultChipTextGood: {
    color: "#1E6B3A",
  },
  resultChipTextWarn: {
    color: "#8A5200",
  },
  resultNote: {
    fontSize: 12,
    lineHeight: 18,
    color: "#8A6F6F",
    marginTop: 8,
  },
  issuesBox: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: "#EBD4D4",
  },
  issuesTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 8,
  },
  issuesTitle: {
    fontSize: 13,
    fontWeight: "800",
    color: "#2B1111",
  },
  issueText: {
    fontSize: 12,
    lineHeight: 18,
    color: "#7A4A4A",
    marginBottom: 3,
  },
  linkText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#8B0000",
    marginTop: 4,
  },

  // List pane
  listPane: {
    width: "100%",
  },
  listPaneWide: {
    flex: 1,
    width: undefined,
    minWidth: 0,
  },
  searchWrap: {
    marginBottom: 12,
    height: 46,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#EBD4D4",
    backgroundColor: "#FAF5F5",
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
  },
  searchInput: {
    flex: 1,
    marginLeft: 8,
    fontSize: 14,
    color: "#2B1111",
    paddingVertical: 0,
    ...(Platform.OS === "web" ? ({ outlineStyle: "none" } as any) : null),
  },
  filterRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 14 },
  filterChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: "#FAF5F5",
    borderWidth: 1,
    borderColor: "#EBD4D4",
  },
  filterChipActive: { backgroundColor: "#8B0000", borderColor: "#8B0000" },
  filterChipText: { fontSize: 13, fontWeight: "700", color: "#7A4A4A" },
  filterChipTextActive: { color: "#FFFFFF" },
  filterChipCount: { fontSize: 12, fontWeight: "800", color: "#8B0000" },
  filterChipCountActive: { color: "rgba(255,255,255,0.85)" },

  emptyBox: {
    alignItems: "center",
    paddingVertical: 36,
    paddingHorizontal: 12,
    borderRadius: 18,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: "#E2BFBF",
    backgroundColor: "#FDFAFA",
  },
  emptyIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: "#F3E6E6",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: "800",
    color: "#2B1111",
    marginBottom: 4,
    textAlign: "center",
  },
  emptyText: {
    fontSize: 13,
    lineHeight: 19,
    color: "#8A6F6F",
    textAlign: "center",
    maxWidth: 320,
  },

  // Records
  listBox: {
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#F0DEDE",
    overflow: "hidden",
    backgroundColor: "#FFFFFF",
  },
  tableHeader: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: "#FAF5F5",
    borderBottomWidth: 1,
    borderBottomColor: "#F0DEDE",
  },
  tableHeadText: {
    fontSize: 11,
    fontWeight: "800",
    color: "#A07C7C",
    textTransform: "uppercase",
    letterSpacing: 0.6,
  },
  avatarSpacer: { width: 40, marginRight: 12 },
  deleteSpacer: { width: 38, marginLeft: 8 },
  colName: { flex: 1, minWidth: 0, paddingRight: 10 },
  colBirthday: { width: 110 },
  colStatus: { width: 170 },

  recordRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderBottomWidth: 1,
    borderBottomColor: "#F3E6E6",
  },
  recordRowLast: {
    borderBottomWidth: 0,
  },
  recordRowFresh: {
    backgroundColor: "#F2FAF4",
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#F3E6E6",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },
  avatarDone: {
    backgroundColor: "#E4F3E8",
  },
  avatarText: {
    fontSize: 13,
    fontWeight: "800",
    color: "#8A6F6F",
  },
  avatarTextDone: {
    color: "#1E6B3A",
  },
  recordBody: {
    flex: 1,
    minWidth: 0,
    paddingRight: 8,
  },
  recordBodyCol: {
    justifyContent: "center",
  },
  recordName: {
    fontSize: 15,
    fontWeight: "700",
    color: "#2B1111",
  },
  recordMeta: {
    fontSize: 12,
    color: "#8A6F6F",
    marginTop: 2,
  },
  recordCell: {
    fontSize: 13,
    color: "#7A4A4A",
  },
  statusWrapMobile: {
    flexDirection: "row",
    marginTop: 6,
  },
  statusCol: {
    flexDirection: "row",
    alignItems: "center",
  },
  statusChip: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: "#F3E6E6",
  },
  statusChipDone: {
    backgroundColor: "#E4F3E8",
  },
  statusChipFresh: {
    borderWidth: 1,
    borderColor: "#1E9B4F",
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: "#B79A9A",
    marginRight: 6,
  },
  statusDotDone: {
    backgroundColor: "#1E9B4F",
  },
  statusChipText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#8A6F6F",
  },
  statusChipTextDone: {
    color: "#1E6B3A",
  },
  deleteButton: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: "#FAF5F5",
    alignItems: "center",
    justifyContent: "center",
    marginLeft: 8,
  },
  showMoreButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    height: 46,
    borderTopWidth: 1,
    borderTopColor: "#F0DEDE",
    backgroundColor: "#FAF5F5",
  },
  showMoreText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#7A4A4A",
  },

  // Delete modal
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(43, 17, 17, 0.45)",
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  modalOverlayMobile: {
    justifyContent: "flex-end",
    padding: 0,
  },
  modalCard: {
    width: "100%",
    maxWidth: 520,
    backgroundColor: "#FFFFFF",
    borderRadius: 28,
    borderWidth: 1,
    borderColor: "#EBD4D4",
    overflow: "hidden",
  },
  modalCardMobile: {
    maxWidth: "100%",
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
    borderBottomWidth: 0,
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 22,
    paddingTop: 22,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: "#F3E6E6",
  },
  modalIconBox: {
    width: 48,
    height: 48,
    borderRadius: 16,
    backgroundColor: "#FBE4E4",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 14,
  },
  modalHeaderText: {
    flex: 1,
    minWidth: 0,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: "800",
    color: "#2B1111",
  },
  modalSubtitle: {
    fontSize: 12,
    color: "#B03A3A",
    fontWeight: "600",
    marginTop: 2,
  },
  modalContent: {
    paddingHorizontal: 22,
    paddingTop: 18,
    paddingBottom: 8,
  },
  modalMessage: {
    fontSize: 15,
    lineHeight: 22,
    color: "#7A4A4A",
  },
  modalFooter: {
    paddingHorizontal: 22,
    paddingTop: 16,
    paddingBottom: 22,
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 12,
  },
  modalFooterMobile: {
    paddingBottom: 28,
  },
  modalButtonMobile: {
    flex: 1,
    paddingHorizontal: 12,
  },
  modalSecondaryButton: {
    height: 46,
    paddingHorizontal: 32,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#E2BFBF",
    backgroundColor: "#FAF5F5",
    alignItems: "center",
    justifyContent: "center",
  },
  modalSecondaryButtonText: {
    fontSize: 14,
    fontWeight: "700",
    color: "#7A4A4A",
  },
  modalDangerButton: {
    height: 46,
    minWidth: 120,
    paddingHorizontal: 32,
    borderRadius: 14,
    backgroundColor: "#8B0000",
    alignItems: "center",
    justifyContent: "center",
  },
  modalDangerButtonText: {
    fontSize: 14,
    fontWeight: "800",
    color: "#FFFFFF",
  },
});