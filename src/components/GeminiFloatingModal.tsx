import Constants from "expo-constants";
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  AppState,
  KeyboardAvoidingView,
  Modal,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from "react-native";
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import { FONT_BODY, FONT_TITLE, WEIGHT_EMPHASIS } from '../theme/typography';

interface GeminiFloatingModalProps {
  visible: boolean;
  onClose: () => void;
  currentStudentId?: string;
}

type ChatMode = "assistant" | "tutor";

type Message = {
  role: "user" | "model";
  text: string;
  fileName?: string;
};

type TutorSuggestion = {
  id: string;
  topic: string;
  text: string;
  courseId?: string | null;
  assignmentId?: string | null;
  courseName?: string | null;
  assignmentTitle?: string | null;
  lastScore?: number | null;
};

const PAGE_SIZE = 30;

// ✅ DAILY USAGE LIMITS (per student)
const DAILY_CHAT_LIMIT = 30; // AI chat prompts/day (text-only messages)
const DAILY_GENERATION_LIMIT = 10; // AI generations/day (prompts that analyze an uploaded file)
const DAILY_UPLOAD_LIMIT = 10; // File uploads/day
const MAX_PROMPT_LENGTH = 500; // 500-character prompt limit
const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB maximum per file
// Note: only 1 file may be attached per prompt — enforced structurally below
// since `selectedFile` holds a single file and the picker only allows one
// selection at a time.

type DailyUsage = {
  date: string;
  chatPrompts: number;
  generations: number;
  fileUploads: number;
};

const getTodayDateString = () => new Date().toISOString().slice(0, 10);

const emptyUsage = (): DailyUsage => ({
  date: getTodayDateString(),
  chatPrompts: 0,
  generations: 0,
  fileUploads: 0,
});

// Usage is stored on the server per account (GET /usage/daily and
// POST /usage/daily/consume), so every device shares the same counts.
// The DAILY_* constants above are for messages/UI and must match the server's
// DAILY_USAGE_LIMITS; the server is the one that actually enforces them.
const usageFromSnapshot = (snap: any): DailyUsage => ({
  date: snap?.date || getTodayDateString(),
  chatPrompts: Number(snap?.counts?.aiChatPrompts) || 0,
  generations: Number(snap?.counts?.aiGenerations) || 0,
  fileUploads: Number(snap?.counts?.aiFileUploads) || 0,
});

const fetchServerUsage = async (): Promise<DailyUsage | null> => {
  try {
    const response = await apiFetch(`${API_BASE_URL}/usage/daily`);
    if (!response.ok) return null;
    return usageFromSnapshot(await response.json());
  } catch {
    return null;
  }
};

type ServerUsageKey = 'aiChatPrompts' | 'aiGenerations' | 'aiFileUploads';

// ok=false only when the server says the daily limit is already used up.
// Network/other failures fail open (the action already happened).
const consumeServerUsage = async (
  key: ServerUsageKey
): Promise<{ ok: boolean; usage: DailyUsage | null }> => {
  try {
    const response = await apiFetch(`${API_BASE_URL}/usage/daily/consume`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key }),
    });
    const data = await response.json().catch(() => null);
    return {
      ok: response.status !== 429,
      usage: data?.usage ? usageFromSnapshot(data.usage) : null,
    };
  } catch {
    return { ok: true, usage: null };
  }
};

function getDefaultMessages(mode: ChatMode): Message[] {
  return [
    {
      role: "model",
      text:
        mode === "assistant"
          ? "Hello. I'm your ParseIT Assistant. How may I assist you today?"
          : "Hello. I'm your ParseIT AI Tutor. Tell me the lesson, topic, assignment, or concept that feels difficult, and we'll study it step by step.",
    },
  ];
}

function getApiBaseUrl() {
  // Prefer the deployed backend URL on every platform — including native /
  // Expo Go — since EXPO_PUBLIC_ vars are inlined for native builds too, not
  // just web. Only fall back to guessing a local dev server's LAN IP when
  // no URL has been configured (e.g. testing against a backend running on
  // your own machine during local dev).
  if (process.env.EXPO_PUBLIC_API_URL) {
    return process.env.EXPO_PUBLIC_API_URL;
  }

  if (Platform.OS === "web") {
    console.warn("EXPO_PUBLIC_API_URL is not set; API calls will fail.");
  }

  const possibleHost =
    Constants.expoConfig?.hostUri ||
    Constants.manifest2?.extra?.expoGo?.debuggerHost ||
    "";

  const host = possibleHost.split(":")[0];

  return host
    ? `http://${host}:5000`
    : "http://192.168.1.5:5000";
}

const API_BASE_URL = getApiBaseUrl();

const apiFetch = (url: string, options: any = {}) =>
  fetch(url, {
    credentials: 'include',
    ...options,
  });

// ✅ HELPER: Detect real MIME type from file extension when picker returns generic type
const getRealMimeType = async (uri: string, fallbackType: string) => {
  if (Platform.OS === 'web') return fallbackType;
  
  try {
    const fileInfo = await FileSystem.getInfoAsync(uri);
    if (fileInfo.exists && fallbackType === 'application/octet-stream') {
      const name = uri.split('/').pop()?.toLowerCase() || '';
      if (name.endsWith('.pdf')) return 'application/pdf';
      if (name.endsWith('.docx')) return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
      if (name.endsWith('.doc')) return 'application/msword';
      if (name.endsWith('.txt')) return 'text/plain';
      if (name.endsWith('.md')) return 'text/markdown';
      if (name.endsWith('.csv')) return 'text/csv';
      if (name.endsWith('.json')) return 'application/json';
      if (name.endsWith('.pptx')) return 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
      if (name.endsWith('.xlsx')) return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
      if (name.endsWith('.png')) return 'image/png';
      if (name.endsWith('.jpg') || name.endsWith('.jpeg')) return 'image/jpeg';
      if (name.endsWith('.webp')) return 'image/webp';
      if (name.endsWith('.gif')) return 'image/gif';
      if (name.endsWith('.bmp')) return 'image/bmp';
    }
  } catch (e) {
    console.warn('MIME detection failed:', e);
  }
  return fallbackType;
};

// ✅ HELPER: Parse limited markdown — only ** for bold, and a leading "* " for bullet points.
// A "* " at the start of a line (no closing asterisk required) always becomes a bullet "• ".
// This function is intentionally strict: it does NOT support single *italic* or _underscore_ —
// any stray single asterisk that ISN'T at the start of a line is left as plain literal text.
const renderFormattedText = (text: string, baseStyle: any) => {
  if (!text) return null;

  const lines = text.split('\n');

  return lines.map((line, lineIndex) => {
    // Detect a bullet line: optional leading whitespace, one "*", then at least one space.
    // No closing "*" is required — this is what makes "* item text" become "• item text".
    const bulletMatch = line.match(/^\s*\*\s+(.*)$/);
    const isBullet = !!bulletMatch;
    const content = isBullet ? bulletMatch[1] : line;

    // Within the (possibly bullet-stripped) content, only **double-asterisk** pairs are bold.
    // Any single "*" left in content (e.g. mid-sentence) is NOT specially handled here on
    // purpose — it will just render as a literal character, which is intended/expected.
    const segments = content.split(/(\*\*[^*]+\*\*)/g).filter((s) => s.length > 0);

    const renderedSegments = segments.map((segment, segIndex) => {
      if (segment.startsWith('**') && segment.endsWith('**') && segment.length > 4) {
        return (
          <Text key={segIndex} style={[baseStyle, { fontWeight: WEIGHT_EMPHASIS }]}>
            {segment.slice(2, -2)}
          </Text>
        );
      }
      return (
        <Text key={segIndex} style={baseStyle}>
          {segment}
        </Text>
      );
    });

    return (
      <Text key={lineIndex} style={baseStyle}>
        {isBullet ? '• ' : ''}
        {renderedSegments}
        {lineIndex < lines.length - 1 ? '\n' : ''}
      </Text>
    );
  });
};

export default function GeminiFloatingModal({
  visible,
  onClose,
  currentStudentId,
}: GeminiFloatingModalProps) {
  const { width, height } = useWindowDimensions();
  const isMobile = width < 768;

  const scrollViewRef = useRef<ScrollView | null>(null);
  const shouldScrollToBottomRef = useRef(true);

  const singleLineHeightRef = useRef(0);
  const [inputHeight, setInputHeight] = useState(42);

  const [mode, setMode] = useState<ChatMode>("assistant");
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [tutorSuggestions, setTutorSuggestions] = useState<TutorSuggestion[]>([]);
  const [loadingTutorSuggestions, setLoadingTutorSuggestions] = useState(false);
  
  const [isAtBottom, setIsAtBottom] = useState(true);

  const [isUploading, setIsUploading] = useState(false);
  const [selectedFile, setSelectedFile] = useState<{ name: string; type: string; uri: string } | null>(null);

  // ✅ Daily usage tracking (chat prompts / generations / uploads)
  const [dailyUsage, setDailyUsage] = useState<DailyUsage>(emptyUsage());
  const [usageLoaded, setUsageLoaded] = useState(false);

  const [messages, setMessages] = useState<Message[]>(
    getDefaultMessages("assistant")
  );

  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  // ---- Cross-device chat sync helpers ----
  // dirtyRef: true only while THIS device has edits that are not saved yet.
  // loadedModeRef: which mode's history was last loaded successfully
  // (saving is blocked until the matching history has been loaded).
  const dirtyRef = useRef(false);
  const loadedModeRef = useRef<ChatMode | null>(null);
  const modeRef = useRef<ChatMode>(mode);
  const messagesRef = useRef<Message[]>(messages);
  modeRef.current = mode;
  messagesRef.current = messages;

  // Use this (instead of setMessages) for messages created on this device.
  const updateMessages = (
    update: Message[] | ((prev: Message[]) => Message[])
  ) => {
    dirtyRef.current = true;
    setMessages(update);
  };

  const saveNow = async (m: ChatMode, msgs: Message[]) => {
    if (!dirtyRef.current || loadedModeRef.current !== m) return;
    try {
      const res = await apiFetch(`${API_BASE_URL}/ai/chat-history/save`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: m, messages: msgs }),
      });
      if (res.ok) dirtyRef.current = false;
    } catch (err) {
      console.warn("Failed to sync chat to server:", err);
    }
  };

  const loadHistory = async (m: ChatMode, force = false) => {
    // Never overwrite unsaved local edits with the server copy.
    if (!force && dirtyRef.current && loadedModeRef.current === m) return;
    try {
      const response = await apiFetch(`${API_BASE_URL}/ai/chat-history/${m}`);
      const data = await response.json();
      if (!response.ok) throw new Error(data?.error || "Failed to load chat history.");
      if (modeRef.current !== m) return; // user switched mode while loading

      const remote: Message[] =
        Array.isArray(data?.data) && data.data.length > 0
          ? data.data
          : getDefaultMessages(m);

      setMessages((prev) =>
        JSON.stringify(prev) === JSON.stringify(remote) ? prev : remote
      );
      loadedModeRef.current = m;
      dirtyRef.current = false;
      setHydrated(true); // only after a SUCCESSFUL load
    } catch (error) {
      // Do NOT mark hydrated and do NOT fall back to the greeting here,
      // otherwise the greeting could be saved over the real history.
      console.warn("Failed to load AI chat history:", error);
    }
  };

  const isAssistant = mode === "assistant";

  const visibleMessages = useMemo(() => {
    return messages.slice(-visibleCount);
  }, [messages, visibleCount]);

  const subtitle = useMemo(
    () =>
      isAssistant
        ? "General support and system help"
        : "Lesson tutoring, guided practice, and learning support",
    [isAssistant]
  );

  const remainingChatPrompts = Math.max(DAILY_CHAT_LIMIT - dailyUsage.chatPrompts, 0);
  const remainingGenerations = Math.max(DAILY_GENERATION_LIMIT - dailyUsage.generations, 0);
  const remainingUploads = Math.max(DAILY_UPLOAD_LIMIT - dailyUsage.fileUploads, 0);
  const isOverPromptLength = input.trim().length > MAX_PROMPT_LENGTH;
  const uploadLimitReached = remainingUploads <= 0;

  const scrollToBottom = (animated = true) => {
    setIsAtBottom(true);
    requestAnimationFrame(() => {
      scrollViewRef.current?.scrollToEnd({ animated });
    });
  };

  const loadOlderMessages = () => {
    if (visibleCount >= messages.length) return;
    shouldScrollToBottomRef.current = false;
    setVisibleCount((prev) => Math.min(prev + PAGE_SIZE, messages.length));
  };

  const handleMessagesScroll = (
    event: NativeSyntheticEvent<NativeScrollEvent>
  ) => {
    const { layoutMeasurement, contentOffset, contentSize } = event.nativeEvent;
    const isAtBottomNow = layoutMeasurement.height + contentOffset.y >= contentSize.height - 50;
    setIsAtBottom(isAtBottomNow);

    const offsetY = contentOffset.y;
    if (offsetY <= 20) {
      loadOlderMessages();
    }
  };

  const handleContentSizeChange = (event: any) => {
    const contentHeight = event.nativeEvent.contentSize.height;
    
    if (singleLineHeightRef.current === 0 && contentHeight > 0) {
      singleLineHeightRef.current = contentHeight;
    }
    
    const singleLineHeight = singleLineHeightRef.current || contentHeight;
    const lines = Math.max(1, Math.round(contentHeight / singleLineHeight));
    const clampedLines = Math.min(lines, 4);
    
    const newHeight = 42 + (clampedLines - 1) * 25;
    
    if (newHeight !== inputHeight) {
      setInputHeight(newHeight);
    }
  };

  useEffect(() => {
    if (!input) {
      setInputHeight(42);
    }
  }, [input]);

  // ✅ Load today's usage from the server whenever the modal opens (or the
  // student changes), so counts spent on another device are reflected here.
  useEffect(() => {
    if (!visible) return;
    const loadUsage = async () => {
      const usage = await fetchServerUsage();
      if (usage) setDailyUsage(usage);
      setUsageLoaded(true);
    };
    loadUsage();
  }, [currentStudentId, visible]);

  // Re-read the account-wide usage right before a gated action (another
  // device may have spent some). Falls back to local state if offline.
  const refreshUsage = async (): Promise<DailyUsage> => {
    const fresh = await fetchServerUsage();
    if (fresh) {
      setDailyUsage(fresh);
      return fresh;
    }
    return dailyUsage;
  };

  // ✅ Spend usage on the server. Returns false if the daily limit was hit.
  const bumpUsage = async (patch: Partial<Omit<DailyUsage, 'date'>>): Promise<boolean> => {
    const fields: Array<[keyof Omit<DailyUsage, 'date'>, ServerUsageKey]> = [
      ['chatPrompts', 'aiChatPrompts'],
      ['generations', 'aiGenerations'],
      ['fileUploads', 'aiFileUploads'],
    ];
    let allOk = true;
    for (const [field, key] of fields) {
      if (!patch[field]) continue;
      const result = await consumeServerUsage(key);
      if (!result.ok) allOk = false;
      if (result.usage) {
        setDailyUsage(result.usage);
      } else {
        // Offline fallback: show the increment locally until the next refresh.
        setDailyUsage((prev) => ({ ...prev, [field]: prev[field] + (patch[field] || 0) }));
      }
    }
    return allOk;
  };

  // Load chat history when the modal opens, refresh it every 10s while open,
  // and again whenever the app returns to the foreground. This is what keeps
  // conversations in sync across devices.
  useEffect(() => {
    if (!visible) return;

    loadHistory(modeRef.current);

    const intervalId = setInterval(() => loadHistory(modeRef.current), 10000);
    const appStateSub = AppState.addEventListener("change", (state) => {
      if (state === "active") loadHistory(modeRef.current);
    });

    return () => {
      clearInterval(intervalId);
      appStateSub.remove();
    };
  }, [visible, currentStudentId]);

  // Save to the server only when this device actually changed something.
  useEffect(() => {
    if (!hydrated || !dirtyRef.current) return;
    const timeoutId = setTimeout(() => saveNow(mode, messages), 1000);
    return () => clearTimeout(timeoutId);
  }, [messages, mode, hydrated]);

  // Flush any pending save when the modal closes.
  useEffect(() => {
    if (!visible) saveNow(modeRef.current, messagesRef.current);
  }, [visible]);

  // Flush any pending save if the component unmounts.
  useEffect(() => {
    return () => {
      saveNow(modeRef.current, messagesRef.current);
    };
  }, []);

  useEffect(() => {
    if (visible) {
      shouldScrollToBottomRef.current = true;
      setVisibleCount(PAGE_SIZE);
      scrollToBottom(false);
    }
  }, [visible]);

  useEffect(() => {
    if (shouldScrollToBottomRef.current) {
      scrollToBottom();
    }
  }, [messages, loading]);

  const loadTutorSuggestions = async () => {
    if (!currentStudentId) {
      setTutorSuggestions([]);
      return;
    }
    try {
      setLoadingTutorSuggestions(true);
      const response = await apiFetch(`${API_BASE_URL}/student-activities/tutor-suggestions/${encodeURIComponent(currentStudentId)}`);
      const data = await response.json();
      if (response.ok && Array.isArray(data?.data)) {
        setTutorSuggestions(data.data);
      }
    } catch (error) {
      console.warn("Failed to load tutor suggestions:", error);
    } finally {
      setLoadingTutorSuggestions(false);
    }
  };

  useEffect(() => {
    if (!visible || mode !== "tutor") return;
    void loadTutorSuggestions();
  }, [visible, mode, currentStudentId]);

  const sendTutorSuggestion = async (suggestion: TutorSuggestion) => {
    if (loading) return;

    // ✅ Enforce daily chat prompt limit (fresh, account-wide count)
    const usageNow = await refreshUsage();
    if (usageNow.chatPrompts >= DAILY_CHAT_LIMIT) {
      Alert.alert(
        'Daily Limit Reached',
        `You've used your ${DAILY_CHAT_LIMIT} AI chat prompts for today. Please come back tomorrow.`
      );
      return;
    }

    shouldScrollToBottomRef.current = true;
    const prompt = suggestion.text || `Help me understand ${suggestion.topic} step by step.`;
    const userMessage: Message = { role: "user", text: prompt };
    const historyForRequest = [...messages, userMessage];
    updateMessages(historyForRequest);
    setVisibleCount(PAGE_SIZE);
    setInput("");
    setLoading(true);
    try {
      const response = await apiFetch(`${API_BASE_URL}/ai/gemini`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: prompt,
          mode: "tutor",
          studentId: currentStudentId || null,
          courseId: suggestion.courseId || null,
          assignmentId: suggestion.assignmentId || null,
          topic: suggestion.topic || null,
          history: historyForRequest.slice(-10),
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data?.error || "Failed to get AI tutor response.");
      }
      updateMessages((prev) => [...prev, { role: "model", text: data.reply || "No response returned." }]);
      setVisibleCount(PAGE_SIZE);
      bumpUsage({ chatPrompts: 1 });
    } catch (error: any) {
      updateMessages((prev) => [...prev, { role: "model", text: `Error: ${error?.message || "Something went wrong."}` }]);
    } finally {
      setLoading(false);
    }
  };

  const handlePickFile = async () => {
    // ✅ Enforce daily file upload limit (fresh, account-wide count)
    const usageNow = await refreshUsage();
    if (usageNow.fileUploads >= DAILY_UPLOAD_LIMIT) {
      Alert.alert(
        'Daily Upload Limit Reached',
        `You can upload up to ${DAILY_UPLOAD_LIMIT} files per day. Please try again tomorrow.`
      );
      return;
    }

    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: [
          'image/*', 'application/pdf', 'text/plain', 'text/csv', 'application/json',
          'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
          'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        ],
        copyToCacheDirectory: true,
        // ✅ 1 file per prompt: only a single selection is allowed
        multiple: false,
      });
      
      if (result.canceled || !result.assets?.length) return;
      const asset = result.assets[0];
      
      // ✅ 10 MB maximum per file
      if (asset.size && asset.size > MAX_FILE_SIZE_BYTES) {
        Alert.alert('File Too Large', 'Please select a file smaller than 10MB.');
        return;
      }

      if (asset.mimeType?.startsWith('video/') || /\.(mp4|mov|avi)$/i.test(asset.name)) {
        Alert.alert('Unsupported File', 'Video uploads are not supported for AI analysis.');
        return;
      }

      let realType = await getRealMimeType(asset.uri, asset.mimeType || 'application/octet-stream');
      const lowerName = asset.name.toLowerCase();
      if (lowerName.endsWith('.png')) realType = 'image/png';
      else if (lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg')) realType = 'image/jpeg';
      else if (lowerName.endsWith('.webp')) realType = 'image/webp';
      else if (lowerName.endsWith('.gif')) realType = 'image/gif';
      else if (lowerName.endsWith('.bmp')) realType = 'image/bmp';
      else if (lowerName.endsWith('.pdf')) realType = 'application/pdf';
      else if (lowerName.endsWith('.ppt')) realType = 'application/vnd.ms-powerpoint';
      else if (lowerName.endsWith('.pptx')) realType = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
      else if (lowerName.endsWith('.xls')) realType = 'application/vnd.ms-excel';
      else if (lowerName.endsWith('.xlsx')) realType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

      // ✅ Count this as one of today's file uploads (server-side, shared across devices)
      const uploadAllowed = await bumpUsage({ fileUploads: 1 });
      if (!uploadAllowed) {
        Alert.alert(
          'Daily Upload Limit Reached',
          `You can upload up to ${DAILY_UPLOAD_LIMIT} files per day. Please try again tomorrow.`
        );
        return;
      }
      setSelectedFile({ name: asset.name, type: realType, uri: asset.uri });
    } catch (err) {
      console.error('Error picking document:', err);
      Alert.alert('Error', 'Failed to pick file.');
    }
  };

  const getBase64FromUri = async (uri: string) => {
    if (Platform.OS === 'web') {
      const response = await fetch(uri);
      const blob = await response.blob();
      return await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => {
          const result = reader.result;
          if (typeof result !== 'string') reject(new Error('Failed to read file as base64.'));
          else resolve(result.includes(',') ? result.split(',')[1] : result);
        };
        reader.onerror = () => reject(new Error('Failed to convert blob to base64.'));
        reader.readAsDataURL(blob);
      });
    }
    return await FileSystem.readAsStringAsync(uri, { encoding: 'base64' });
  };

  const sendMessage = async () => {
    const trimmed = input.trim();
    if ((!trimmed && !selectedFile) || loading) return;

    // ✅ 500-character prompt limit
    if (trimmed.length > MAX_PROMPT_LENGTH) {
      Alert.alert('Message Too Long', `Please keep your message under ${MAX_PROMPT_LENGTH} characters.`);
      return;
    }

    // A prompt with an attached file counts as an "AI generation";
    // a plain text prompt counts as an "AI chat prompt".
    const isGenerationRequest = !!selectedFile;

    // ✅ Enforce daily limits using the fresh, account-wide count
    const usageNow = await refreshUsage();

    // ✅ Enforce daily AI generation limit (file-based prompts)
    if (isGenerationRequest && usageNow.generations >= DAILY_GENERATION_LIMIT) {
      Alert.alert(
        'Daily Limit Reached',
        `You've used your ${DAILY_GENERATION_LIMIT} AI generations for today. Please try again tomorrow.`
      );
      return;
    }

    // ✅ Enforce daily AI chat prompt limit (text-only prompts)
    if (!isGenerationRequest && usageNow.chatPrompts >= DAILY_CHAT_LIMIT) {
      Alert.alert(
        'Daily Limit Reached',
        `You've used your ${DAILY_CHAT_LIMIT} AI chat prompts for today. Please come back tomorrow.`
      );
      return;
    }

    shouldScrollToBottomRef.current = true;
    let fileBase64 = '';
    let fileName = '';
    let fileType = '';

    if (selectedFile) {
      setIsUploading(true);
      try {
        const base64Data = await getBase64FromUri(selectedFile.uri);
        if (!base64Data || base64Data.length < 100) throw new Error('File content is empty or too small.');
        fileBase64 = base64Data;
        fileName = selectedFile.name;
        fileType = selectedFile.type;
      } catch (error: any) {
        Alert.alert('Upload Failed', error.message || 'Could not process the selected file.');
        setIsUploading(false);
        return;
      }
      setIsUploading(false);
    }

    const userMessage: Message = { role: "user", text: trimmed, fileName: selectedFile?.name };
    const historyForRequest = [...messages, userMessage];

    updateMessages(historyForRequest);
    setVisibleCount(PAGE_SIZE);
    setInput("");
    setSelectedFile(null);
    setLoading(true);

    try {
      const response = await apiFetch(`${API_BASE_URL}/ai/gemini`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: trimmed || `Analyze the uploaded file "${fileName}" and provide a detailed summary.`,
          mode,
          studentId: currentStudentId || null,
          history: historyForRequest.slice(-10),
          fileBase64: fileBase64 || undefined,
          fileName: fileName || undefined,
          fileType: fileType || undefined,
        }),
      });

      const data = await response.json();
      if (!response.ok) throw new Error(data?.error || "Failed to get AI response.");

      updateMessages((prev) => [...prev, { role: "model", text: data.reply || "No response returned." }]);
      setVisibleCount(PAGE_SIZE);

      // ✅ Only count usage against the daily limit on a successful response
      if (isGenerationRequest) {
        bumpUsage({ generations: 1 });
      } else {
        bumpUsage({ chatPrompts: 1 });
      }
    } catch (error: any) {
      updateMessages((prev) => [...prev, { role: "model", text: `Error: ${error?.message || "Something went wrong."}` }]);
    } finally {
      setLoading(false);
    }
  };

  // Switch mode: flush the old mode's pending save, then load the new mode's history.
  const resetForMode = async (nextMode: ChatMode) => {
    if (nextMode === mode || loading) return;
    shouldScrollToBottomRef.current = true;
    setLoading(true);
    try {
      await saveNow(mode, messages);   // save the old mode first
      loadedModeRef.current = null;    // block saves until the new mode is loaded
      modeRef.current = nextMode;
      setMode(nextMode);
      setInput("");
      setVisibleCount(PAGE_SIZE);
      await loadHistory(nextMode, true);
    } finally {
      setLoading(false);
    }
  };

  const handleClose = () => {
    if (loading) return;
    onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={handleClose}>
      <KeyboardAvoidingView 
        behavior={Platform.OS === 'ios' ? 'padding' : undefined} 
        style={styles.backdrop}
      >
        <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={handleClose} />
        <SafeAreaView style={styles.safeAreaWrapper}>
          <View
            style={[
              styles.modalContainer,
              {
                width: isMobile ? width * 0.95 : 460,
                height: isMobile ? height * 0.78 : 690,
                right: isMobile ? width * 0.025 : 24,
                bottom: isMobile ? 18 : 24,
              },
            ]}
          >
            {/* HEADER */}
            <View style={styles.header}>
              <View style={styles.headerAvatar}>
                <MaterialCommunityIcons name="robot-happy-outline" size={22} color="#8B0000" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.title}>ParseIT Assistant</Text>
                <Text style={styles.subtitle}>{subtitle}</Text>
              </View>

              <TouchableOpacity 
                style={styles.closeBtn} 
                onPress={handleClose} 
                disabled={loading}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <MaterialCommunityIcons name="close" size={22} color="#6B7280" />
              </TouchableOpacity>
            </View>

            {/* Mode Switch */}
            <View style={styles.modeSwitchWrap}>
              <TouchableOpacity
                style={[styles.modeButton, isAssistant && styles.modeButtonActive]}
                onPress={() => resetForMode("assistant")}
                disabled={loading}
              >
                <Text style={[styles.modeButtonText, isAssistant && styles.modeButtonTextActive]}>Assistant</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modeButton, !isAssistant && styles.modeButtonActive]}
                onPress={() => resetForMode("tutor")}
                disabled={loading}
              >
                <Text style={[styles.modeButtonText, !isAssistant && styles.modeButtonTextActive]}>AI Tutor</Text>
              </TouchableOpacity>
            </View>

            {/* ✅ Daily Usage Indicator */}
            {usageLoaded && (
              <View style={[styles.usageBar, isMobile && styles.usageBarMobile]}>
                {[
                  { icon: "message-text-outline", label: "Chats", left: remainingChatPrompts, limit: DAILY_CHAT_LIMIT },
                  { icon: "auto-fix", label: "Generations", left: remainingGenerations, limit: DAILY_GENERATION_LIMIT },
                  { icon: "paperclip", label: "Uploads", left: remainingUploads, limit: DAILY_UPLOAD_LIMIT },
                ].map((item) =>
                  isMobile ? (
                    // Small screens: three equal columns, count on top and label below.
                    <View key={item.label} style={[styles.usageChip, styles.usageChipMobile]}>
                      <View style={styles.usageCountRow}>
                        <MaterialCommunityIcons name={item.icon} size={12} color="#8B0000" />
                        <Text style={styles.usageChipText} numberOfLines={1} maxFontSizeMultiplier={1.2}>
                          {item.left}/{item.limit}
                        </Text>
                      </View>
                      <Text style={styles.usageChipLabel} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.2}>
                        {item.label}
                      </Text>
                    </View>
                  ) : (
                    <View key={item.label} style={styles.usageChip}>
                      <MaterialCommunityIcons name={item.icon} size={12} color="#8B0000" />
                      <Text style={styles.usageChipText}>{item.label} {item.left}/{item.limit}</Text>
                    </View>
                  )
                )}
              </View>
            )}

            
            {/* Messages Wrapper */}
            <View style={{ flex: 1 }}>
              <ScrollView
                ref={scrollViewRef}
                contentContainerStyle={styles.messages}
                showsVerticalScrollIndicator={true}
                onScroll={handleMessagesScroll}
                scrollEventThrottle={16}
                keyboardShouldPersistTaps="handled"
                onContentSizeChange={() => {
                  if (shouldScrollToBottomRef.current) scrollToBottom(false);
                }}
              >
                {visibleCount < messages.length && (
                  <View style={styles.loadOlderWrap}>
                    <Text style={styles.loadOlderText}>Scroll up to load older messages</Text>
                  </View>
                )}
                {visibleMessages.map((message, index) => {
                  const isUser = message.role === "user";
                  const actualIndex = messages.length - visibleMessages.length + index;
                  return (
                    <View key={`${message.role}-${actualIndex}`} style={[styles.messageRow, isUser ? styles.userRow : styles.botRow]}>
                      {!isUser && (
                        <View style={styles.botLabelContainer}>
                          <MaterialCommunityIcons name="robot-outline" size={14} color="#8B0000" />
                          <Text style={styles.botLabel}>{mode === "assistant" ? "ParseIT Assistant" : "AI Tutor"}</Text>
                        </View>
                      )}
                      <View style={[styles.messageBubble, isUser ? styles.userBubble : styles.botBubble]}>
                        {message.fileName && (
                          <View style={[styles.fileAttachment, isUser ? styles.fileAttachmentUser : styles.fileAttachmentBot]}>
                            <MaterialCommunityIcons name="file-document-outline" size={16} color={isUser ? "#FFF" : "#8B0000"} />
                            <Text style={[styles.fileAttachmentText, isUser && { color: "#FFF" }]} numberOfLines={1}>
                              {message.fileName}
                            </Text>
                          </View>
                        )}
                        {!!message.text && (
                          <Text style={isUser ? styles.userText : styles.botText}>
                            {renderFormattedText(message.text, isUser ? styles.userText : styles.botText)}
                          </Text>
                        )}
                      </View>
                    </View>
                  );
                })}
                {loading && (
                  <View style={[styles.messageRow, styles.botRow]}>
                    <View style={styles.botLabelContainer}>
                      <MaterialCommunityIcons name="robot-outline" size={14} color="#8B0000" />
                      <Text style={styles.botLabel}>{mode === "assistant" ? "ParseIT Assistant" : "AI Tutor"}</Text>
                    </View>
                    <View style={[styles.messageBubble, styles.botBubble, styles.thinkingBubble]}>
                      <ActivityIndicator size="small" color="#8B0000" />
                      <Text style={styles.thinkingText}>Thinking...</Text>
                    </View>
                  </View>
                )}
              </ScrollView>

              {/* Scroll to Bottom Floating Button */}
              {!isAtBottom && (
                <TouchableOpacity 
                  style={styles.scrollToBottomBtn} 
                  onPress={() => scrollToBottom(true)}
                  activeOpacity={0.8}
                >
                  <MaterialCommunityIcons name="chevron-down" size={24} color="#8B0000" />
                </TouchableOpacity>
              )}
            </View>

            {/* Input Area */}
            <View style={styles.inputArea}>
              {selectedFile && (
                <View style={styles.selectedFileBadge}>
                  <MaterialCommunityIcons name="file-document-outline" size={16} color="#8B0000" />
                  <Text style={styles.selectedFileText} numberOfLines={1} ellipsizeMode="middle">
                    {selectedFile.name}
                  </Text>
                  <TouchableOpacity onPress={() => setSelectedFile(null)} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                    <MaterialCommunityIcons name="close-circle" size={18} color="#9CA3AF" />
                  </TouchableOpacity>
                </View>
              )}
              <View style={styles.inputRow}>
                <TouchableOpacity 
                  style={[styles.uploadBtn, uploadLimitReached && styles.uploadBtnDisabled]} 
                  onPress={handlePickFile}
                  disabled={loading || isUploading}
                >
                  <MaterialCommunityIcons 
                    name={selectedFile ? "file-check-outline" : "paperclip"} 
                    size={22} 
                    color={selectedFile ? "#16A34A" : uploadLimitReached ? "#D1D5DB" : "#6B7280"} 
                  />
                </TouchableOpacity>

                <TextInput
                  style={[
                    styles.input,
                    { height: inputHeight, borderRadius: Math.min(inputHeight / 2, 21) },
                    isOverPromptLength && styles.inputError,
                  ]}
                  placeholder={mode === "tutor" ? "Ask about a difficult lesson..." : "Type your question..."}
                  placeholderTextColor="#9CA3AF"
                  value={input}
                  onChangeText={setInput}
                  editable={!loading && !isUploading}
                  returnKeyType="send"
                  multiline
                  maxLength={MAX_PROMPT_LENGTH}
                  textAlignVertical="top"
                  onContentSizeChange={handleContentSizeChange}
                  onKeyPress={(e) => {
                    if (e.nativeEvent.key === 'Enter') {
                      if (Platform.OS === 'web') {
                        const nativeEvent = e.nativeEvent as any;
                        if (!nativeEvent.shiftKey) {
                          e.preventDefault?.();
                          sendMessage();
                        }
                      }
                    }
                  }}
                />

                <TouchableOpacity
                  style={[styles.sendBtn, (loading || isUploading) && styles.sendBtnDisabled]}
                  onPress={sendMessage}
                  disabled={loading || isUploading}
                >
                  {loading || isUploading ? (
                    <ActivityIndicator size="small" color="#FFF" />
                  ) : (
                    <MaterialCommunityIcons name="send" size={18} color="#FFF" />
                  )}
                </TouchableOpacity>
              </View>
              {input.length > 0 && (
                <Text style={[styles.charCounter, isOverPromptLength && styles.charCounterError]}>
                  {input.length}/{MAX_PROMPT_LENGTH}
                </Text>
              )}
            </View>
          </View>
        </SafeAreaView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.15)" },
  safeAreaWrapper: { flex: 1, justifyContent: 'flex-end', alignItems: 'flex-end' },
  modalContainer: {
    backgroundColor: "#FFFFFF", borderRadius: 24, overflow: "hidden",
    shadowColor: "#000", shadowOffset: { width: 0, height: 10 }, shadowOpacity: 0.15, shadowRadius: 20, elevation: 15,
    marginBottom: 20,
  },
  header: { 
    flexDirection: 'row', 
    justifyContent: 'space-between', 
    alignItems: 'center', 
    paddingHorizontal: 20, 
    paddingTop: 18, 
    paddingBottom: 14, 
    borderBottomWidth: 1, 
    borderBottomColor: "#F3F4F6", 
    backgroundColor: "#FFFFFF" 
  },
  headerAvatar: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: "#F7EDED",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },
  title: { fontFamily: FONT_TITLE, fontSize: 18, fontWeight: "800", color: "#8B0000" },
  subtitle: { fontFamily: FONT_BODY, marginTop: 4, fontSize: 12, color: "#6B7280", fontWeight: "500" },
  
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F3F4F6',
    justifyContent: 'center',
    alignItems: 'center',
  },

  modeSwitchWrap: { flexDirection: "row", marginHorizontal: 16, marginTop: 12, marginBottom: 4, backgroundColor: "#F3F4F6", borderRadius: 999, padding: 4 },
  modeButton: { flex: 1, height: 38, borderRadius: 999, alignItems: "center", justifyContent: "center" },
  modeButtonActive: { backgroundColor: "#8B0000", shadowColor: "#8B0000", shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.2, shadowRadius: 4, elevation: 3 },
  modeButtonText: { fontFamily: FONT_BODY, fontSize: 13, fontWeight: "700", color: "#6B7280" },
  modeButtonTextActive: { color: "#FFF" },

  usageBar: {
    marginHorizontal: 16,
    paddingVertical: 8,
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: 6,
  },
  usageBarMobile: { marginHorizontal: 12, flexWrap: "nowrap" },
  usageChipMobile: { flex: 1, minWidth: 0, flexDirection: "column", gap: 1, paddingHorizontal: 4, borderRadius: 12 },
  usageCountRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  usageChipLabel: { fontFamily: FONT_BODY, fontSize: 10, fontWeight: "600", color: "#8A6F6F", textAlign: "center" },
  usageChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: "#FAF5F5",
    borderWidth: 1,
    borderColor: "#EBD4D4",
  },
  usageChipText: { fontFamily: FONT_BODY, fontSize: 10.5, fontWeight: "700", color: "#6B0000" },
  usageBarText: { fontFamily: FONT_BODY, fontSize: 11, fontWeight: "600", color: "#9CA3AF", textAlign: "center" },
  
  messages: { padding: 16, paddingBottom: 20, flexGrow: 1 },
  loadOlderWrap: { alignItems: "center", marginBottom: 16 },
  loadOlderText: { fontFamily: FONT_BODY, fontSize: 12, color: "#9CA3AF", fontWeight: "500" },
  
  messageRow: { marginBottom: 16, maxWidth: "85%" },
  userRow: { alignSelf: "flex-end", alignItems: "flex-end" },
  botRow: { alignSelf: "flex-start", alignItems: "flex-start" },
  
  botLabelContainer: { flexDirection: 'row', alignItems: 'center', marginBottom: 6, marginLeft: 4, gap: 4 },
  botLabel: { fontFamily: FONT_BODY, fontSize: 12, fontWeight: "700", color: "#8B0000" },
  
  messageBubble: { paddingHorizontal: 14, paddingVertical: 12, borderRadius: 18, maxWidth: '100%' },
  botBubble: { 
    alignSelf: "flex-start", backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E5E7EB", 
    borderRadius: 18, borderTopLeftRadius: 4, 
    shadowColor: "#000", shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.05, shadowRadius: 4, elevation: 2 
  },
  userBubble: { alignSelf: "flex-end", backgroundColor: "#8B0000", borderRadius: 18, borderTopRightRadius: 4 },
  thinkingBubble: { flexDirection: "row", alignItems: "center", gap: 10 },
  thinkingText: { fontFamily: FONT_BODY, fontSize: 13, color: "#8A6F6F", fontWeight: "600" },
  
  botText: { fontFamily: FONT_BODY, color: "#1F2937", fontSize: 14, lineHeight: 22, fontWeight: "400" },
  userText: { fontFamily: FONT_BODY, color: "#FFFFFF", fontSize: 14, lineHeight: 22, fontWeight: "400" },
  
  fileAttachment: {
    flexDirection: 'row', alignItems: 'center', paddingVertical: 6, paddingHorizontal: 10, 
    borderRadius: 16, marginBottom: 8, gap: 6,
  },
  fileAttachmentBot: { backgroundColor: '#F8F0F0', borderWidth: 1, borderColor: '#E8CCCC' },
  fileAttachmentUser: { backgroundColor: 'rgba(255,255,255,0.2)' },
  fileAttachmentText: { fontFamily: FONT_BODY, fontSize: 13, fontWeight: '600', color: '#6B0000', flex: 1 },

  inputArea: {
    paddingHorizontal: 14, paddingTop: 10, paddingBottom: 14,
    borderTopWidth: 1, borderTopColor: "#F3F4F6", backgroundColor: "#FFFFFF",
  },
  selectedFileBadge: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: '#F8F0F0',
    borderWidth: 1, borderColor: '#E8CCCC', paddingHorizontal: 12, paddingVertical: 8,
    borderRadius: 14, marginBottom: 10, gap: 8,
  },
  selectedFileText: { fontFamily: FONT_BODY, flex: 1, fontSize: 13, color: '#6B0000', fontWeight: '600' },
  
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 10 },
  uploadBtn: {
    width: 42, height: 42, borderRadius: 21, backgroundColor: '#F3F4F6',
    justifyContent: 'center', alignItems: 'center',
  },
  uploadBtnDisabled: { backgroundColor: '#F9FAFB' },
  input: { fontFamily: FONT_BODY,
    flex: 1,
    borderWidth: 1.5, borderColor: "#E5E7EB",
    paddingHorizontal: 16, paddingVertical: 10,
    color: "#111827", backgroundColor: "#F9FAFB", fontSize: 14, fontWeight: "500",
  },
  inputError: { borderColor: "#D32F2F" },
  charCounter: { fontFamily: FONT_BODY, marginTop: 6, fontSize: 11, color: "#9CA3AF", textAlign: "right", fontWeight: "500" },
  charCounterError: { color: "#D32F2F", fontWeight: "700" },
  sendBtn: {
    width: 42, height: 42, borderRadius: 21, backgroundColor: "#8B0000",
    alignItems: "center", justifyContent: "center",
    shadowColor: "#8B0000", shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 6, elevation: 4,
  },
  sendBtnDisabled: { backgroundColor: "#C57F7F", shadowOpacity: 0 },
  
  tutorSuggestionWrap: { paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: "#F3F4F6", backgroundColor: "#FAFAFA" },
  tutorSuggestionHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 10 },
  tutorSuggestionTitle: { fontFamily: FONT_TITLE, fontSize: 12, fontWeight: "800", color: "#6B0000", textTransform: "uppercase", letterSpacing: 0.5 },
  tutorSuggestionList: { paddingRight: 10 },
  tutorSuggestionBubble: { maxWidth: 200, backgroundColor: "#FFF", borderWidth: 1, borderColor: "#E8CCCC", borderRadius: 16, paddingHorizontal: 12, paddingVertical: 10, marginRight: 10, shadowColor: "#000", shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 2, elevation: 1 },
  tutorSuggestionBubbleText: { fontFamily: FONT_BODY, color: "#111827", fontWeight: "700", fontSize: 13, lineHeight: 18 },
  tutorSuggestionScore: { fontFamily: FONT_BODY, color: "#8B0000", fontWeight: "700", fontSize: 11, marginTop: 4 },
  tutorSuggestionEmpty: { fontFamily: FONT_BODY, color: "#9CA3AF", fontSize: 13, paddingVertical: 8, fontStyle: "italic" },

  scrollToBottomBtn: {
    position: 'absolute',
    bottom: 16,
    right: 16,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
    elevation: 4,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
});