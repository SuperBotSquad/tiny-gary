import Link from "next/link";
import { AppShell } from "@/components/studio/app-shell";
import {
  BookOpen,
  Check,
  Clapperboard,
  Flag,
  Maximize2,
  MessageSquare,
  Play,
  Sliders,
  Sparkles,
  Star,
  Volume2,
} from "lucide-react";
import { Button } from "@/components/ui/button";

export default function HelpPage() {
  return (
    <AppShell>
      <div className="space-y-8 pb-12">
        {/* Header Hero */}
        <div className="rounded-xl border border-border bg-gradient-to-br from-card via-card to-muted/40 p-6 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 px-2.5 py-0.5 text-xs font-semibold text-emerald-400">
                <Sparkles className="size-3" /> Human Director &amp; Operator Guide
              </div>
              <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">SNN Studio User Guide</h1>
              <p className="max-w-2xl text-sm text-muted-foreground leading-relaxed">
                The collaborative AI video production suite designed for seamless pairing between human creative directors and autonomous agents.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button asChild variant="outline" size="sm">
                <a href="/api/docs" target="_blank" rel="noreferrer" className="gap-1.5">
                  <BookOpen className="size-4" /> Agent API Docs
                </a>
              </Button>
            </div>
          </div>

          {/* Quick-Jump Anchors */}
          <div className="mt-6 flex flex-wrap gap-2 border-t border-border/60 pt-4 text-xs">
            <a href="#views" className="rounded-md bg-muted/80 px-2.5 py-1 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors">
              🎬 Core Views &amp; Controls
            </a>
            <a href="#flow-controls" className="rounded-md bg-muted/80 px-2.5 py-1 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors">
              🎛️ Director Controls Bar
            </a>
            <a href="#auditioning" className="rounded-md bg-muted/80 px-2.5 py-1 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors">
              🔊 Cinema Stage &amp; Auditioning
            </a>
            <a href="#take-bin" className="rounded-md bg-muted/80 px-2.5 py-1 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors">
              ⭐ Candidate Drawers &amp; Natural Toggle
            </a>
            <a href="#beat-actions" className="rounded-md bg-muted/80 px-2.5 py-1 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors">
              📋 Beat Actions &amp; Duplication
            </a>
            <a href="#notes-telemetry" className="rounded-md bg-muted/80 px-2.5 py-1 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors">
              📝 Notes &amp; Prompt Telemetry
            </a>
            <a href="#assembly" className="rounded-md bg-muted/80 px-2.5 py-1 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors">
              📦 Video Assembly &amp; QA
            </a>
          </div>
        </div>

        {/* Section 1: Core Views */}
        <section id="views" className="space-y-4">
          <div className="flex items-center gap-2">
            <div className="flex size-7 items-center justify-center rounded-lg bg-blue-500/10 text-blue-400 border border-blue-500/30">
              <Clapperboard className="size-4" />
            </div>
            <h2 className="text-lg font-semibold tracking-tight">1. Core Workflow &amp; Views</h2>
          </div>
          <p className="text-xs text-muted-foreground">
            SNN Studio organizes your deliverable into structured narrative moments called <strong>Beats</strong>. Switch between three specialized views in the header navigation:
          </p>
          <div className="grid gap-3 md:grid-cols-3">
            <div className="rounded-lg border border-border bg-card p-4 space-y-2">
              <div className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                <span className="text-lg">🎬</span> Flow View (Default)
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed">
                The primary creative canvas and Director Deck. Displays beats in responsive multi-column layouts with full-width Cinema Stages, real-time audio visualization, screenplay notes, generation telemetry, and Candidate Take Drawers.
              </p>
            </div>

            <div className="rounded-lg border border-border bg-card p-4 space-y-2">
              <div className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                <span className="text-lg">🎞️</span> Filmstrip View
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed">
                A continuous horizontal filmstrip showing the active visual plate for every beat in sequential order. Ideal for reviewing visual pacing, color grading continuity, and narrative flow across the entire episode.
              </p>
            </div>

            <div className="rounded-lg border border-border bg-card p-4 space-y-2">
              <div className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                <span className="text-lg">⏱️</span> Timeline View
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed">
                A traditional multi-track non-linear editor (V1, V2, A1, A2). Allows frame-accurate slip trims, audio volume envelopes, and clip placement before final master assembly.
              </p>
            </div>
          </div>
        </section>

        {/* Section 1.5: Flow View Controls Bar */}
        <section id="flow-controls" className="space-y-4">
          <div className="flex items-center gap-2">
            <div className="flex size-7 items-center justify-center rounded-lg bg-sky-500/10 text-sky-400 border border-sky-500/30">
              <Sliders className="size-4" />
            </div>
            <h2 className="text-lg font-semibold tracking-tight">2. Flow View Controls Bar</h2>
          </div>
          <p className="text-xs text-muted-foreground">
            The Director Controls Bar sits directly above your beats in Flow View, providing instant control over aspect ratios, overlays, density, and filtering:
          </p>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-border bg-card p-3.5 space-y-1.5">
              <div className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                <span>📐</span> 16:9 vs 9:16 Shorts Mode
              </div>
              <p className="text-[11px] text-muted-foreground leading-relaxed">
                Toggle seamlessly between broadcast 16:9 widescreen and 9:16 vertical shorts format. Cinema stage players and candidate thumbnails adapt automatically.
              </p>
            </div>

            <div className="rounded-lg border border-border bg-card p-3.5 space-y-1.5">
              <div className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                <span>🎯</span> Safe Zones Overlay
              </div>
              <p className="text-[11px] text-muted-foreground leading-relaxed">
                Display broadcast and mobile safe area guides. In 9:16 mode, displays title-safe margins and TikTok / YouTube Shorts UI overlay zones (comment bar, profile buttons).
              </p>
            </div>

            <div className="rounded-lg border border-border bg-card p-3.5 space-y-1.5">
              <div className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                <span>🔲</span> 2, 3, or 4 Column Density
              </div>
              <p className="text-[11px] text-muted-foreground leading-relaxed">
                Switch grid layout density instantly. Use 2 Columns for detailed editing, 3 Columns for standard balance, or 4 Columns for high-density episode-wide reviews.
              </p>
            </div>

            <div className="rounded-lg border border-border bg-card p-3.5 space-y-1.5">
              <div className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                <span>🔍</span> Real-Time Beat Search
              </div>
              <p className="text-[11px] text-muted-foreground leading-relaxed">
                Filter beats instantly by typing in the search bar. Matches beat numbers, titles, characters (e.g. Mara, Jonas), or script dialogue words in real time.
              </p>
            </div>
          </div>
        </section>

        {/* Section 2: Three Levels of Auditioning & Cinema Stage */}
        <section id="auditioning" className="space-y-4">
          <div className="flex items-center gap-2">
            <div className="flex size-7 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
              <Volume2 className="size-4" />
            </div>
            <h2 className="text-lg font-semibold tracking-tight">3. Cinema Stage &amp; Auditioning Levels</h2>
          </div>
          <p className="text-xs text-muted-foreground">
            The Cinema Stage is the centerpiece of each beat card. It features an adaptive aspect ratio player, Empty Stage states, a dedicated Stage Audio Desk, and three audition levels:
          </p>

          <div className="space-y-3">
            <div className="rounded-lg border border-border bg-card p-4 flex flex-col md:flex-row gap-4 items-start">
              <div className="rounded-md bg-muted/60 p-2 border border-border/80 shrink-0 text-center w-full md:w-44">
                <span className="text-xs font-semibold text-foreground block">Cinema Stage &amp; Audio Desk</span>
                <span className="text-[10px] text-muted-foreground block mt-0.5">Stage Media Viewer</span>
              </div>
              <div className="space-y-1 text-xs text-muted-foreground leading-relaxed">
                <p className="font-medium text-foreground">Adaptive Aspect Ratio &amp; Stage Audio Desk</p>
                <p>
                  The Cinema Stage dynamically renders in 16:9 or 9:16 aspect ratio with the current active take. When previewing audio tracks, the stage transforms into the <strong>Stage Audio Desk</strong> featuring live animated frequency spectrum bars and duration tracking. When no take is active, an inviting <strong>Empty Stage</strong> state allows 1-click asset picking from the project library.
                </p>
              </div>
            </div>

            <div className="rounded-lg border border-border bg-card p-4 flex flex-col md:flex-row gap-4 items-start">
              <div className="rounded-md bg-emerald-500/10 border border-emerald-500/30 p-2 shrink-0 text-center w-full md:w-44">
                <span className="text-xs font-semibold text-emerald-400 block flex items-center justify-center gap-1">
                  <Play className="size-3 fill-current" /> Quick Beat Preview
                </span>
                <span className="text-[10px] text-emerald-300/80 block mt-0.5">Beat Sync Engine</span>
              </div>
              <div className="space-y-1 text-xs text-muted-foreground leading-relaxed">
                <p className="font-medium text-foreground">Multi-Stem Synchronized Beat Playback</p>
                <p>
                  Click <strong>Preview Beat</strong> in the beat card header. SNN Studio plays the active visual plate in real-time synchrony with all approved audio stems (dialogue, Foley sound effects, ambient background beds, and musical cues) with animated waveform feedback and scrubbable timeline.
                  The video take&apos;s own audio always plays alongside the stems. Mute it, or trim it in dB, with the <strong>Video Audio</strong> control in the take bar under the stage; the setting is saved on the take and used by Preview Whole Video and the render.
                </p>
              </div>
            </div>

            <div className="rounded-lg border border-border bg-card p-4 flex flex-col md:flex-row gap-4 items-start">
              <div className="rounded-md bg-purple-500/10 border border-purple-500/30 p-2 shrink-0 text-center w-full md:w-44">
                <span className="text-xs font-semibold text-purple-400 block flex items-center justify-center gap-1">
                  <Maximize2 className="size-3" /> Theater Mode
                </span>
                <span className="text-[10px] text-purple-300/80 block mt-0.5">Stem Mixer Console</span>
              </div>
              <div className="space-y-1 text-xs text-muted-foreground leading-relaxed">
                <p className="font-medium text-foreground">Full-Screen Preview &amp; Interactive Stem Console</p>
                <p>
                  Click the <strong>Theater</strong> expand icon in the top right of the beat player. Opens a full-resolution theater screen with a dedicated audio stem mixing console. Adjust dB levels for individual dialogue and music tracks, solo or mute stems, mute the video&apos;s own audio, and loop beat playback.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Section 3: Take Bin & Single Winner */}
        <section id="take-bin" className="space-y-4">
          <div className="flex items-center gap-2">
            <div className="flex size-7 items-center justify-center rounded-lg bg-yellow-500/10 text-yellow-400 border border-yellow-500/30">
              <Star className="size-4 fill-current" />
            </div>
            <h2 className="text-lg font-semibold tracking-tight">4. Candidate Take Drawers &amp; Reference Assets</h2>
          </div>
          <p className="text-xs text-muted-foreground">
            SNN Studio organizes takes into non-destructive collapsible drawers for 5 modalities: <strong>Start Img</strong>, <strong>Stop Img</strong>, <strong>Video</strong>, <strong>Audio</strong>, and <strong>Reference Assets</strong>.
          </p>

          <div className="rounded-lg border border-border bg-card p-4 space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <div className="rounded-md border border-amber-500/30 bg-amber-500/5 p-3 space-y-1">
                <span className="text-xs font-semibold text-amber-300">Start Image Drawer</span>
                <p className="text-[11px] text-muted-foreground">Frame 1 visual plate. Single winner (★). Establishes framing, camera staging, and character appearance.</p>
              </div>
              <div className="rounded-md border border-indigo-500/30 bg-indigo-500/5 p-3 space-y-1">
                <span className="text-xs font-semibold text-indigo-300">Stop Image Drawer</span>
                <p className="text-[11px] text-muted-foreground">Optional end-frame plate. Single winner (★). Used for morphological transitions or motion endpoints.</p>
              </div>
              <div className="rounded-md border border-blue-500/30 bg-blue-500/5 p-3 space-y-1">
                <span className="text-xs font-semibold text-blue-300">Video Takes Drawer</span>
                <p className="text-[11px] text-muted-foreground">Rendered video clips. Single winner (★). Takes precedence in beat playback.</p>
              </div>
              <div className="rounded-md border border-emerald-500/30 bg-emerald-500/5 p-3 space-y-1">
                <span className="text-xs font-semibold text-emerald-300">Audio Stems Drawer</span>
                <p className="text-[11px] text-muted-foreground">Multi-stem approved. Dialogue lines, sound effects, ambient beds, and music play together in sync.</p>
              </div>
              <div className="rounded-md border border-purple-500/30 bg-purple-500/5 p-3 space-y-1">
                <span className="text-xs font-semibold text-purple-300">Reference Assets Drawer</span>
                <p className="text-[11px] text-muted-foreground">Attach reference images, style plates, motion references, and audio cues with &quot;Why is this included?&quot; notes and full-size preview.</p>
              </div>
            </div>

            <div className="rounded-md bg-muted/40 p-3 border border-border text-xs space-y-2">
              <div className="font-semibold text-foreground flex items-center gap-1.5">
                <Check className="size-3.5 text-emerald-400" /> How Reference Assets &amp; Natural Toggles Work:
              </div>
              <ul className="list-disc list-inside space-y-1 text-muted-foreground text-[11px]">
                <li><strong>Visual Singles (Start, Stop, Video):</strong> Click any inactive candidate take card to select it as the active winner (★); click again to deselect and return to a clean empty stage.</li>
                <li><strong>Multi-Active References:</strong> Reference assets support unlimited concurrent active takes without deactivating your primary visual plates. Each card features an inline &quot;Why is this included?&quot; director note and full preview modal.</li>
                <li><strong>Reference Moodboard:</strong> Clicking the <code className="text-foreground">Refs</code> tab switches the Cinema Stage to a visual moodboard displaying reference thumbnails and director intent notes. Clicking any card opens a full-size preview dialog.</li>
                <li><strong>All Studio Media Scope &amp; Quick Delete:</strong> Media Library provides a 3-way scope switcher (<code className="text-foreground">All Studio Media</code>, <code className="text-foreground">This Project</code>, <code className="text-foreground">Shared Only</code>) and quick hover delete on asset cards.</li>
              </ul>
            </div>
          </div>
        </section>

        {/* Section 4.5: Beat Actions & Duplication */}
        <section id="beat-actions" className="space-y-4">
          <div className="flex items-center gap-2">
            <div className="flex size-7 items-center justify-center rounded-lg bg-orange-500/10 text-orange-400 border border-orange-500/30">
              <Sparkles className="size-4" />
            </div>
            <h2 className="text-lg font-semibold tracking-tight">5. Beat Actions: Duplication &amp; Insertion</h2>
          </div>
          <p className="text-xs text-muted-foreground">
            Directing complex scenes requires fluid storyboarding. Every beat card header provides dedicated action buttons:
          </p>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-lg border border-border bg-card p-4 space-y-2">
              <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                <span>📋</span> Duplicate Beat
              </span>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Click <strong>Duplicate</strong> in the card header. Clones the beat, its notes, and all candidate takes into a new beat immediately following, shifting subsequent beats forward.
              </p>
            </div>

            <div className="rounded-lg border border-border bg-card p-4 space-y-2">
              <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                <span>➕</span> Insert Blank Beat
              </span>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Click <strong>+ Insert</strong> in the card header or <strong>+ Add Beat</strong> in the Flow Controls bar to create a fresh, empty beat card ready for new scripting and take staging.
              </p>
            </div>

            <div className="rounded-lg border border-border bg-card p-4 space-y-2">
              <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                <span>🗑️</span> Delete Beat
              </span>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Safely removes the beat and re-indexes remaining beats in sequence. Unbound candidate takes remain permanently safe in the project asset library.
              </p>
            </div>
          </div>
        </section>

        {/* Section 6: Notes & Telemetry */}
        <section id="notes-telemetry" className="space-y-4">
          <div className="flex items-center gap-2">
            <div className="flex size-7 items-center justify-center rounded-lg bg-amber-500/10 text-amber-400 border border-amber-500/30">
              <MessageSquare className="size-4" />
            </div>
            <h2 className="text-lg font-semibold tracking-tight">6. Director&apos;s Notes &amp; Generation Telemetry</h2>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-lg border border-border bg-card p-4 space-y-2">
              <h3 className="text-sm font-semibold text-foreground">Director&apos;s Notes &amp; Script</h3>
              <p className="text-xs text-muted-foreground leading-relaxed">
                The unified editor on every beat card holds all character dialogue, voice lines, staging instructions, and camera angles. Changes are auto-saved on blur and immediately accessible to AI agents polling the project.
              </p>
              <div className="rounded bg-muted/60 p-2.5 text-[11px] font-mono text-muted-foreground border border-border/60">
                MARA: &quot;You said the boat would be here by six.&quot;<br />
                [Camera pulls back slowly, 24fps film grain, dim studio key lighting]
              </div>
            </div>

            <div className="rounded-lg border border-border bg-card p-4 space-y-2">
              <h3 className="text-sm font-semibold text-foreground">Generation Telemetry &amp; Prompt Copy</h3>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Directly below the notes, SNN Studio surfaces the exact recipe used to render the active take: the AI model badge, random seed, and prompt snippet. Click <strong>Copy</strong> to instantly copy the full prompt to your clipboard.
              </p>
              <div className="flex items-center gap-2 text-xs">
                <span className="rounded bg-muted px-2 py-0.5 font-mono text-[10px]">model: video-i2v-model</span>
                <span className="rounded bg-muted px-2 py-0.5 font-mono text-[10px]">seed: 88001</span>
                <span className="text-emerald-400 text-[11px] font-medium ml-auto">1-Click Prompt Copy</span>
              </div>
            </div>
          </div>
        </section>

        {/* Section 7: Assembly & QA */}
        <section id="assembly" className="space-y-4">
          <div className="flex items-center gap-2">
            <div className="flex size-7 items-center justify-center rounded-lg bg-indigo-500/10 text-indigo-400 border border-indigo-500/30">
              <Sliders className="size-4" />
            </div>
            <h2 className="text-lg font-semibold tracking-tight">7. Video Assembly &amp; Automated QA</h2>
          </div>
          <p className="text-xs text-muted-foreground">
            Once all beats are reviewed and approved, SNN Studio compiles your video deliverables with broadcast-grade standards:
          </p>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-lg border border-border bg-card p-4 space-y-2">
              <span className="text-xs font-semibold text-foreground">⚡ Draft Preview Proxy (720p)</span>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Fast multi-thread FFmpeg compilation using cached proxies. Allows immediate whole-video playback and pacing verification before rendering the final master.
              </p>
            </div>

            <div className="rounded-lg border border-border bg-card p-4 space-y-2">
              <span className="text-xs font-semibold text-foreground">🏆 Broadcast Master Export (1080p)</span>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Full-resolution master assembly with automatic EBU R128 loudness normalization (-14 LUFS integrated, -1.0 dB true peak) and lip-sync frame validation.
              </p>
            </div>
          </div>
        </section>

        {/* Comments on a whole video or project */}
        <div className="rounded-xl border border-border bg-card p-5 space-y-2">
          <h3 className="text-sm font-semibold text-foreground">Comments: Beat, Video, Project</h3>
          <p className="text-xs text-muted-foreground leading-relaxed">
            Comment on one beat from its card. For a note about the <strong>whole video</strong> (pacing, music, the ending), use the <strong>Comments</strong> button in the editor header. For a note about the <strong>whole project</strong> (a standing instruction for every video), use the <strong>Comments</strong> tab on the project page. Each shows how many are still open; resolve one when it is dealt with. Agents see open comments at all three levels.
          </p>
        </div>

        {/* Section 6: AI Agent Pairing */}
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Flag className="size-4 text-emerald-400" />
            <h3 className="text-sm font-semibold text-foreground">Need a Retake? Let the Agent Handle It</h3>
          </div>
          <p className="text-xs text-muted-foreground leading-relaxed">
            If a generated video has visual glitches or bad lip-sync, simply switch the beat status dropdown to <strong>Needs Retake</strong>. The Comments drawer opens immediately so you can add your directorial critique. Connected AI agents automatically receive a <code className="text-emerald-300">retake_requested</code> event, adjust their generation prompts or seeds, and stage a revised <code className="text-emerald-300">Take 2</code> for your review!
          </p>
          <div className="flex items-center gap-2 pt-1">
            <Button asChild size="xs" variant="secondary">
              <Link href="/projects">← Back to Projects</Link>
            </Button>
            <Button asChild size="xs" variant="outline">
              <a href="/api/docs" target="_blank" rel="noreferrer">Open Agent API Docs →</a>
            </Button>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
