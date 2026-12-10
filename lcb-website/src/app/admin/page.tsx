import Link from "next/link";
import { kvGet } from "@/lib/kv";
import { getApplicationsConfig } from "@/lib/admin";
import { getViewsSummary } from "@/lib/analytics";
import type { NewsItem } from "@/content/news";
import { effectiveEventStatus, type Event } from "@/content/events";
import type { Article } from "@/content/articles";
import type { PressItem } from "@/content/press";

export const dynamic = "force-dynamic";

export default async function AdminDashboardPage() {
  const [news, events, apps, , views, articles, pressItems] = await Promise.all([
    kvGet<NewsItem[]>("data:news"),
    kvGet<Event[]>("data:events"),
    getApplicationsConfig(),
    kvGet<{ images: unknown[] }>("data:gallery-manifest"),
    getViewsSummary(),
    kvGet<Article[]>("data:articles").catch(() => [] as Article[]),
    kvGet<PressItem[]>("data:press").catch(() => [] as PressItem[]),
  ]);

  const upcomingCount = events.filter((e) => effectiveEventStatus(e) === "upcoming").length;
  const featuredNews  = news.find((n) => n.featured);

  const analytics  = views.days;
  const maxViews   = Math.max(...analytics.map((d) => d.views), 1);
  const todayKey   = analytics[analytics.length - 1]?.date;
  const viewStats  = [
    { label: "Today",          value: views.today.toLocaleString() },
    { label: "Last 7 days",    value: views.last7.toLocaleString(),
      delta: views.change7 },
    { label: "Daily avg (30d)", value: views.avg30.toLocaleString() },
    { label: "All time",       value: views.allTime === null ? "—" : views.allTime.toLocaleString() },
  ];

  const liveArticles = (articles ?? []) as Article[];
  const livePress    = (pressItems ?? []) as PressItem[];

  const statsCards = [
    { label: "News Items",        value: news.length,         href: "/admin/newsroom"   },
    { label: "Upcoming Events",   value: upcomingCount,       href: "/admin/events"     },
    { label: "Forum Articles",    value: liveArticles.length, href: "/admin/articles"   },
    { label: "Press Coverage",    value: livePress.length,    href: "/admin/press"      },
  ];

  const quickActions = [
    { href: "/admin/newsroom",  label: "Add News Item",      icon: "📰" },
    { href: "/admin/events",    label: "Add Event",          icon: "📅" },
    { href: "/admin/press",     label: "Add Press Coverage", icon: "🗞️" },
    { href: "/admin/articles",  label: "Add Forum Article",  icon: "✍️" },
  ];

  return (
    <div className="max-w-4xl space-y-8">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-white">Dashboard</h1>
        <p className="mt-1 text-sm text-white/40">Overview of your website content</p>
      </div>

      {/* Stats grid */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {statsCards.map((stat) => (
          <Link
            key={stat.label}
            href={stat.href}
            className="group rounded-2xl border border-white/[0.07] bg-white/[0.03] p-5 transition-all hover:border-white/[0.12] hover:bg-white/[0.05]"
          >
            <p className="text-3xl font-bold text-white group-hover:text-[#4F9CEB]">
              {stat.value}
            </p>
            <p className="mt-1 text-xs text-white/40">{stat.label}</p>
          </Link>
        ))}
      </div>

      {/* Analytics — page views chart */}
      <div className="rounded-2xl border border-white/[0.07] bg-white/[0.03] p-6">
        <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-white">Visits</h2>
            <p className="mt-0.5 text-xs text-white/40">
              Last 30 days · one visit per browser session · UTC days
              {views.best ? ` · best day ${views.best.label} (${views.best.views.toLocaleString()})` : ""}
            </p>
          </div>
        </div>
        <dl className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {viewStats.map((v) => (
            <div key={v.label} className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2.5">
              <dt className="text-[11px] text-white/40">{v.label}</dt>
              <dd className="mt-0.5 flex items-baseline gap-2">
                <span className="text-xl font-bold text-white">{v.value}</span>
                {"delta" in v && v.delta !== null && v.delta !== undefined && (
                  <span
                    className={`text-[11px] font-medium ${v.delta >= 0 ? "text-emerald-400" : "text-rose-400"}`}
                    title="Compared with the 7 days before"
                  >
                    {v.delta >= 0 ? "▲" : "▼"} {Math.abs(v.delta)}%
                  </span>
                )}
              </dd>
            </div>
          ))}
        </dl>
        {/* Bar chart */}
        <div className="flex h-24 items-end gap-[3px]" role="img" aria-label={`Daily visits, last 30 days. Peak ${maxViews}.`}>
          {analytics.map((day) => {
            const heightPct = maxViews > 0 ? (day.views / maxViews) * 100 : 0;
            const isToday   = day.date === todayKey;
            return (
              <div key={day.date} className="group relative flex flex-1 flex-col items-center gap-1">
                {/* Tooltip */}
                <div className="pointer-events-none absolute bottom-full mb-1 hidden rounded bg-[#1a1a2e] px-2 py-1 text-[10px] text-white/80 group-hover:block whitespace-nowrap z-10">
                  {day.label}: {day.views}
                </div>
                <div
                  className={`w-full rounded-sm transition-all ${
                    isToday ? "bg-[#4F9CEB]" : "bg-white/[0.12] group-hover:bg-white/[0.20]"
                  }`}
                  style={{ height: `${Math.max(heightPct, day.views > 0 ? 4 : 1)}%` }}
                />
              </div>
            );
          })}
        </div>
        <div className="mt-2 flex justify-between text-[10px] text-white/25">
          <span>{analytics[0]?.label}</span>
          <span>Today</span>
        </div>
      </div>

      {/* Quick actions */}
      <div>
        <h2 className="mb-3 text-sm font-medium uppercase tracking-wider text-white/30">
          Quick Actions
        </h2>
        <div className="flex flex-wrap gap-3">
          {quickActions.map((action) => (
            <Link
              key={action.href}
              href={action.href}
              className="inline-flex items-center gap-2 rounded-xl border border-white/[0.08] bg-white/[0.03] px-4 py-2.5 text-sm text-white/70 transition-all hover:border-[#4F9CEB]/30 hover:bg-[#4F9CEB]/10 hover:text-white"
            >
              <span>{action.icon}</span>
              {action.label}
            </Link>
          ))}
        </div>
      </div>

      {/* Featured news */}
      <div>
        <h2 className="mb-3 text-sm font-medium uppercase tracking-wider text-white/30">
          Featured News
        </h2>
        {featuredNews ? (
          <div className="rounded-2xl border border-[#4F9CEB]/20 bg-[#4F9CEB]/5 p-5">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#4F9CEB]/20">
                <span className="h-1.5 w-1.5 rounded-full bg-[#4F9CEB]" />
              </span>
              <div>
                <p className="text-sm font-medium text-white">{featuredNews.title}</p>
                <p className="mt-1 text-xs text-white/40">
                  {featuredNews.dateLabel} · {featuredNews.category}
                </p>
              </div>
            </div>
          </div>
        ) : (
          <p className="text-sm text-white/30">
            No featured news set. Mark one item as featured in the Newsroom.
          </p>
        )}
      </div>

      {/* Applications status */}
      <div>
        <h2 className="mb-3 text-sm font-medium uppercase tracking-wider text-white/30">
          Applications Status
        </h2>
        <div className="grid grid-cols-2 gap-3">
          {[
            { label: "Campus Leads", config: apps.campusLeads },
            { label: "Central Team", config: apps.centralTeam },
          ].map(({ label, config }) => (
            <div
              key={label}
              className="flex items-center gap-3 rounded-xl border border-white/[0.07] bg-white/[0.03] px-4 py-3"
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  config.open
                    ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]"
                    : "bg-white/20"
                }`}
              />
              <div>
                <p className="text-sm text-white/80">{label}</p>
                <p className="text-xs text-white/30">{config.open ? "Open" : "Closed"}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
