"use client";
import { Bookmark, Globe, Heart, MessageCircle, MoreHorizontal, Music2, Repeat2, Send, Share2, ThumbsUp } from "lucide-react";
import { BrandAvatar, Media, RichLine } from "./ui";
import { PlatformIcon } from "./platform-icon";
import { captionFor, finalFor, variantOf } from "@/lib/posts";
import { dayMonth } from "@/lib/format";
import type { Brand, Post, Version } from "@/lib/types";

/** Seletor único de rede: controla tudo o que muda de rede para rede na página. */
export function NetSwitch({ platforms, value, onChange, label = "Ver em" }: { platforms: string[]; value: string; onChange: (p: string) => void; label?: string }) {
  if (platforms.length < 2) return null;
  return (
    <div className="net-switch" role="tablist" aria-label="Rede">
      <span className="small muted">{label}</span>
      <div className="pl-tabs">
        {platforms.map((p) => (
          <button key={p} role="tab" aria-selected={p === value} className={p === value ? "on" : ""} onClick={() => onChange(p)}>
            <PlatformIcon name={p} size={13} /> {p}
          </button>
        ))}
      </div>
    </div>
  );
}

function Visual({ post, version, ratio, dark }: { post: Post; version?: Version; ratio: string; dark?: boolean }) {
  const first = post.slides[0]?.text ?? "";
  return (
    <Media url={version?.url} kind={version?.kind} seed={post.id} className="np-media" style={{ aspectRatio: ratio.replace(":", " / ") }} controls>
      {!version && (
        <div className={`np-empty ${dark ? "dark" : ""}`}>
          {first ? <span className="np-slide"><RichLine text={first} /></span> : <span>Visual em preparação</span>}
        </div>
      )}
    </Media>
  );
}

function Caption({ text, tags, tagClass }: { text: string; tags: string; tagClass: string }) {
  if (!text && !tags) return <span className="np-faint">Sem legenda</span>;
  return (
    <>
      <span className="pre">{text}</span>
      {tags && <>{text ? " " : ""}<span className={tagClass}>{tags}</span></>}
    </>
  );
}

/**
 * Simulação de como a publicação aparece em cada rede: grafismo no tamanho certo e a legenda dessa rede.
 * Nunca mostra números inventados (gostos, visualizações…).
 */
export function NetworkPreview({ post, brand, platform, versions }: { post: Post; brand?: Brand | null; platform: string; versions: Version[] }) {
  const v = variantOf(post, platform);
  const copy = captionFor(post, platform);
  const version = finalFor(post, versions, platform);
  const name = brand?.name ?? "Marca";
  const handle = brand?.handle || name.toLowerCase().replace(/\s+/g, "");
  const when = post.date ? dayMonth(post.date) : "Agora";

  if (platform === "TikTok" || (platform === "YouTube" && v.ratio === "9:16")) {
    return (
      <div className="np np-tt">
        <Visual post={post} version={version} ratio="9:16" dark />
        <div className="np-tt-rail" aria-hidden>
          <BrandAvatar brand={brand} />
          <Heart /><MessageCircle /><Bookmark /><Share2 />
        </div>
        <div className="np-tt-text">
          <b>@{handle}</b>
          <div className="np-clamp"><Caption text={copy.caption} tags={copy.hashtags} tagClass="np-tt-tag" /></div>
          <span className="tiny"><Music2 size={12} /> som original · {name}</span>
        </div>
        <span className="np-badge"><PlatformIcon name={platform} size={12} /> {platform === "YouTube" ? "Shorts" : "TikTok"}</span>
      </div>
    );
  }

  if (platform === "Facebook" || platform === "LinkedIn") {
    const fb = platform === "Facebook";
    return (
      <div className={`np ${fb ? "np-fb" : "np-li"}`}>
        <div className="np-head">
          <BrandAvatar brand={brand} />
          <div className="col" style={{ gap: 0, flex: 1, minWidth: 0 }}>
            <b>{name}</b>
            <span className="np-sub">{fb ? <>{when} · <Globe size={11} /></> : <>{brand?.sector || "Empresa"} · {when} · <Globe size={11} /></>}</span>
          </div>
          <MoreHorizontal size={18} className="np-faint" />
        </div>
        <div className="np-text"><Caption text={copy.caption} tags={copy.hashtags} tagClass={fb ? "np-fb-tag" : "np-li-tag"} /></div>
        <Visual post={post} version={version} ratio={v.ratio} />
        <div className="np-actions">
          <span><ThumbsUp /> Gosto</span><span><MessageCircle /> Comentar</span>
          {fb ? <span><Share2 /> Partilhar</span> : <><span><Repeat2 /> Republicar</span><span><Send /> Enviar</span></>}
        </div>
      </div>
    );
  }

  if (platform === "Pinterest") {
    return (
      <div className="np np-pin">
        <Visual post={post} version={version} ratio={v.ratio} />
        <b className="np-pin-title">{post.title}</b>
        <div className="np-clamp small"><Caption text={copy.caption} tags="" tagClass="" /></div>
        <div className="row small" style={{ gap: 8 }}><BrandAvatar brand={brand} /> {name}</div>
      </div>
    );
  }

  if (platform === "YouTube") {
    return (
      <div className="np np-yt">
        <Visual post={post} version={version} ratio={v.ratio} />
        <div className="row" style={{ gap: 10, alignItems: "flex-start", padding: "12px 4px 0" }}>
          <BrandAvatar brand={brand} />
          <div className="col" style={{ gap: 2 }}>
            <b>{post.title}</b>
            <span className="np-sub">{name} · {when}</span>
          </div>
        </div>
        <div className="np-text np-clamp small"><Caption text={copy.caption} tags={copy.hashtags} tagClass="np-li-tag" /></div>
      </div>
    );
  }

  // Instagram (e por defeito)
  return (
    <div className="np np-ig">
      <div className="np-head">
        <BrandAvatar brand={brand} />
        <b style={{ flex: 1 }}>{handle}</b>
        <MoreHorizontal size={18} />
      </div>
      <Visual post={post} version={version} ratio={v.ratio} />
      <div className="np-icons"><Heart /><MessageCircle /><Send /><span className="spacer" /><Bookmark /></div>
      <div className="np-text"><b>{handle}</b> <Caption text={copy.caption} tags={copy.hashtags} tagClass="np-ig-tag" /></div>
      <span className="np-date">{when}</span>
    </div>
  );
}
