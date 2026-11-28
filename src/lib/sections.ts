import {
  Home,
  MessageCircle,
  CheckSquare,
  PiggyBank,
  HandCoins,
  List,
  LayoutDashboard,
  BarChart3,
  FileText,
  Sprout,
  BookHeart,
  History,
  Settings,
  Activity,
  type LucideIcon,
} from "lucide-react";

/** Every section of the app — used by the menu and by chat to open pages. */
export interface Section {
  href: string;
  label: string;
  hint: string;
  icon: LucideIcon;
  /** words that mean this section when he asks in chat */
  keywords: RegExp;
}

export const SECTIONS: Section[] = [
  { href: "/", label: "অফিস", hint: "Adriana-র কাছে ফেরো", icon: Home, keywords: /অফিস|হোম|home/i },
  { href: "/chat", label: "চ্যাট", hint: "Adriana-র সাথে কথা", icon: MessageCircle, keywords: /চ্যাট|chat/i },
  { href: "/tasks", label: "টাস্ক", hint: "করণীয় আর রিমাইন্ডার", icon: CheckSquare, keywords: /টাস্ক|কাজের তালিকা|করণীয়|task|to-?do|রিমাইন্ডার/i },
  { href: "/money", label: "টাকা-পয়সা", hint: "বাজেট, দেশে পাঠানো, প্রজেক্ট", icon: PiggyBank, keywords: /বাজেট|টাকা-?পয়সা|দেশে.{0,12}পাঠা|বাড়িতে.{0,12}পাঠা|রেমিট|প্রজেক্ট|budget|remit|project|excel/i },
  { href: "/debts", label: "ধার", hint: "কে কত পাবে, কাকে কত দেবো", icon: HandCoins, keywords: /ধার|পাওনা|দেনা|debt|loan/i },
  { href: "/lists", label: "তালিকা", hint: "সব এন্ট্রি, খোঁজা, এডিট", icon: List, keywords: /তালিকা|এন্ট্রি|খরচের লিস্ট|list|entries/i },
  { href: "/dashboard", label: "ড্যাশবোর্ড", hint: "আজকের হিসাব এক নজরে", icon: LayoutDashboard, keywords: /ড্যাশবোর্ড|dashboard/i },
  { href: "/insights", label: "বিশ্লেষণ", hint: "চার্ট আর ট্রেন্ড", icon: BarChart3, keywords: /বিশ্লেষণ|চার্ট|গ্রাফ|insight|chart/i },
  { href: "/reports", label: "রিপোর্ট", hint: "সাপ্তাহিক আর মাসিক", icon: FileText, keywords: /রিপোর্ট|report/i },
  { href: "/goals", label: "লক্ষ্য", hint: "অভ্যাস আর স্ট্রিক", icon: Sprout, keywords: /লক্ষ্য|অভ্যাস|স্ট্রিক|goal|habit|streak/i },
  { href: "/memory", label: "স্মৃতি", hint: "Adriana যা মনে রাখে", icon: BookHeart, keywords: /স্মৃতি|ডায়েরি|memory|diary/i },
  { href: "/history", label: "পুরনো চ্যাট", hint: "আগের কথাবার্তা", icon: History, keywords: /পুরনো চ্যাট|আগের চ্যাট|history/i },
  { href: "/settings", label: "সেটিংস", hint: "কণ্ঠ, PIN, নোটিফিকেশন", icon: Settings, keywords: /সেটিংস|setting/i },
  { href: "/diagnostics", label: "ডায়াগনস্টিক", hint: "সিস্টেমের অবস্থা", icon: Activity, keywords: /ডায়াগনস্টিক|diagnostic/i },
];

const OPEN_VERB = /দেখাও|দেখাবে|দাও তো|রিপোর্ট দাও|দেখান|দেখতে চাই|দেখি তো|খোলো|খুলো|খুলে দাও|খুলে দিও|নিয়ে যাও|যাও তো|\bopen\b|\bshow\b|go to|take me/i;
const QUESTION = /কত|কী কী|কি কি|কোন|কেমন|অবস্থা|\?|how much|what/i;

/**
 * Which section a chat message asks to open, if any.
 * "বাজেট দেখাও" → /money. A question about a section ("বাজেটের অবস্থা কী?") also opens it,
 * unless the message was something to save.
 */
export function sectionToOpen(text: string, savedSomething: boolean): Section | null {
  const hit = SECTIONS.find((s) => s.href !== "/chat" && s.keywords.test(text));
  if (!hit) return null;
  if (OPEN_VERB.test(text)) return hit;
  if (!savedSomething && hit.href !== "/" && QUESTION.test(text)) return hit;
  return null;
}
