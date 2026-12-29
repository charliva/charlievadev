import { Download } from "lucide-react";
import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { preload } from "react-dom";

import type { BeatName } from "@/app/_components/player/beats";
import { Device } from "@/app/_components/player/device";
import { FinishGround, FinishPicker } from "@/app/_components/player/finish-picker";
import { MODEL_URL } from "@/app/_components/player/model-url";
import { Price, Total } from "@/app/_components/player/money";
import { DropAnywhere, MusicPicker } from "@/app/_components/player/music-picker";
import styles from "@/app/_components/player/player.module.css";
import { Reveal } from "@/app/_components/player/reveal";
import { CONTACT } from "@/app/_content/links";
import {
  card,
  close,
  colours,
  hero,
  inside,
  keys,
  music,
  owned,
  parts,
  playerPage,
  take,
} from "@/app/_content/player";
import { site, siteUrl } from "@/app/_content/site";
import { cn } from "@/lib/utils";

const { title, description, path } = playerPage;

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: path },
  openGraph: {
    title,
    description,
    url: `${siteUrl}${path}`,
    siteName: "charlieva.dev",
    locale: "en_GB",
    type: "website",
  },
  twitter: { card: "summary_large_image", title, description },
};

export const viewport: Viewport = { themeColor: "#e3e7ea" };

const email = CONTACT.find((link) => link.key === "Email");

type Layout = "words-left" | "words-right" | "between" | "facing" | "below";

/** Stands in for the 3D model until it is ready, and instead of it where WebGL isn't available. */
function Still({ src, alt = "", first = false }: { src: string; alt?: string; first?: boolean }) {
  // eslint-disable-next-line @next/next/no-img-element -- needs to swap out with no layout of its own
  return <img className={styles.still} src={src} alt={alt} loading={first ? "eager" : "lazy"} fetchPriority={first ? "high" : "auto"} />;
}

/**
 * A section with the device in it. The frame stands still in the window for a moment while the
 * section scrolls by. The device is fitted into the slot, which no words can enter.
 */
function Scene({ still, layout, className, children }: { still: BeatName; layout: Layout; className?: string; children: React.ReactNode }) {
  return (
    <div className={cn(styles.frame, className)} data-frame data-layout={layout}>
      {children}
      <div className={styles.slot} data-slot>
        <Still src={`/player/stills/${still}.webp`} />
      </div>
    </div>
  );
}

function Copy({ title, body, children }: { title: string; body?: string; children?: React.ReactNode }) {
  return (
    <div className={styles.copy}>
      <h2 className={styles.title}>{title}</h2>
      {body && <p className={styles.body}>{body}</p>}
      {children}
    </div>
  );
}

export default function PlayerPage() {
  // Fetched alongside the scripts instead of after them.
  preload(MODEL_URL, { as: "fetch", crossOrigin: "anonymous" });
  return (
    <div className={styles.page} data-player-page>
      <header className={styles.header}>
        <Link href="/" className={styles.home}>
          {site.name}
        </Link>
        <nav aria-label="On this page" className={styles.nav}>
          {playerPage.nav.map((link) => (
            <a key={link.href} href={link.href}>
              {link.label}
            </a>
          ))}
        </nav>
      </header>

      <Device />

      <section className={cn(styles.scene, styles.hero)} data-beat="hero">
        <div className={styles.frame} data-frame data-layout="words-left">
          <div className={styles.copy}>
            <h1 className={styles.headline}>
              {hero.headline.map((line) => (
                <span key={line}>{line} </span>
              ))}
            </h1>
            <p className={styles.body}>{hero.lead}</p>
            <div className={styles.actions}>
              <a className={styles.button} href={hero.primary.href}>
                {hero.primary.label}
              </a>
              <a className={styles.textLink} href={hero.secondary.href}>
                {hero.secondary.label}
              </a>
            </div>
          </div>
          <div className={styles.slot} data-slot>
            <Still src="/player/poster.webp" alt="The MP3 player: a white case with a small screen and a ring of five keys" first />
          </div>
        </div>
      </section>

      <section className={cn(styles.scene, styles.white)} data-beat="owned">
        <Scene still="owned" layout="between">
          <h2 className={styles.statement}>{owned.title}</h2>
          <p className={styles.body}>{owned.then}</p>
          <p className={styles.body}>
            {owned.now.map((piece) =>
              typeof piece === "string" ? (
                piece
              ) : (
                <a key={piece.href} href={piece.href} target="_blank" rel="noreferrer">
                  {piece.label}
                </a>
              ),
            )}
          </p>
        </Scene>
      </section>

      <section className={cn(styles.scene, styles.grey)} data-beat="card">
        <Scene still="card" layout="words-left">
          <Copy {...card} />
        </Scene>
      </section>

      <section id="music" className={cn(styles.scene, styles.sky)} data-beat="music">
        <Scene still="music" layout="words-right">
          <Copy {...music}>
            <MusicPicker />
          </Copy>
        </Scene>
      </section>

      <section className={cn(styles.scene, styles.grey)} data-beat="keys">
        <Scene still="keys" layout="words-left">
          <Copy {...keys} />
        </Scene>
      </section>

      <div id="inside" className={styles.dark}>
        <section className={styles.scene} data-beat="back">
          <Scene still="back" layout="facing">
            <h2 className={styles.title}>{inside.back.title}</h2>
            <p className={styles.body}>{inside.back.body}</p>
          </Scene>
        </section>
        <section className={styles.scene} data-beat="open">
          <Scene still="open" layout="words-right">
            <Copy {...inside.open} />
          </Scene>
        </section>
        <section className={styles.scene} data-beat="explode">
          <Scene still="explode" layout="below" className={styles.labelled}>
            <Copy {...inside.explode} />
          </Scene>
        </section>
        <section className={styles.scene} data-beat="board">
          <Scene still="board" layout="below" className={styles.labelled}>
            <Copy {...inside.board} />
          </Scene>
        </section>
      </div>

      <FinishGround id="colours" className={cn(styles.scene, styles.colours)} data-beat="finishes">
        <Scene still="finishes" layout="words-left">
          <Copy {...colours}>
            <FinishPicker />
          </Copy>
        </Scene>
      </FinishGround>

      <section id="files" className={cn(styles.flow, styles.white)}>
        <div>
          <h2 className={styles.title} data-rise>
            {take.title}
          </h2>
          {take.licences.map(({ label, href }) => (
            <p key={href} className={styles.body} data-rise>
              <a href={href}>{label}</a>
            </p>
          ))}
        </div>
        <ul className={styles.files}>
          {take.groups.map(({ title, files }) =>
            files ? (
              files.map((file) => (
                <li key={file.name} data-rise>
                  <a href={file.href} download={file.name} className={styles.file}>
                    <span className={styles.fileTitle}>{file.title}</span>
                    <span className={styles.fileSize}>
                      {file.format}, {file.size}
                    </span>
                    <Download aria-hidden="true" />
                  </a>
                </li>
              ))
            ) : (
              <li key={title} className={cn(styles.file, styles.coming)} data-rise>
                <span className={styles.fileTitle}>{title}</span>
                <span className={styles.fileSize}>Coming</span>
              </li>
            ),
          )}
        </ul>
      </section>

      <section id="parts" className={cn(styles.white, styles.parts)}>
        <h2 className={styles.title} data-rise>
          About <Total kr={parts.total} /> of parts.
        </h2>
        <ul className={styles.partList}>
          {parts.rows.map(({ image, mm: [width, height], part, price, pack }) => (
            <li key={part} className={width > 40 ? styles.wide : undefined} data-rise>
              {/* eslint-disable-next-line @next/next/no-img-element -- tiny pictures, sized in millimetres by the stylesheet */}
              <img
                src={`/player/parts/${image}.webp`}
                alt=""
                width={Math.round(width * 12)}
                height={Math.round(height * 12)}
                loading="lazy"
                style={{ "--w": width } as React.CSSProperties}
              />
              <h3>{part}</h3>
              <p>
                <Price kr={price} /> {pack}
              </p>
            </li>
          ))}
        </ul>
      </section>

      <footer className={cn(styles.scene, styles.close)} data-beat="close">
        <Scene still="close" layout="words-left">
          <div className={styles.copy}>
            <p className={styles.closeTitle}>
              {close.title.map((line) => (
                <span key={line}>{line} </span>
              ))}
            </p>
            <nav aria-label="Elsewhere" className={styles.closeLinks}>
              <Link href="/">Home</Link>
              <a href={site.githubUrl} target="_blank" rel="noreferrer">
                GitHub
              </a>
              {email && <a href={email.href}>Say hi</a>}
            </nav>
            <p className={styles.ai}>{close.ai}</p>
          </div>
        </Scene>
      </footer>

      <DropAnywhere />
      <Reveal />
    </div>
  );
}
