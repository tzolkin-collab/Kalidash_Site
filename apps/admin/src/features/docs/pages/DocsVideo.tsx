import { useState } from 'react';
import { Play } from 'lucide-react';
import type { DocVideo } from '../data/types';

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

function VideoThumb({ video }: { video: DocVideo }) {
  return (
    <span className="sdocs-vthumb">
      <img src={video.poster} alt="" loading="lazy" />
      <span className="sdocs-vthumb-play" aria-hidden="true"><Play size={14} fill="currentColor" /></span>
      <span className="sdocs-vthumb-time">{clock(video.seconds)}</span>
    </span>
  );
}

/** Aulas ao lado do texto: uma linha com a capa; ao clicar, o vídeo abre ali mesmo e começa a tocar. */
export function VideoRows({ items }: { items: DocVideo[] }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div className="sdocs-videos">
      {items.map((video) =>
        open === video.src ? (
          <figure key={video.src} className="sdocs-vplayer">
            <video src={video.src} poster={video.poster} controls autoPlay playsInline />
            <figcaption><strong>{video.title}</strong><span>{video.caption}</span></figcaption>
          </figure>
        ) : (
          <button key={video.src} type="button" className="sdocs-vrow" onClick={() => setOpen(video.src)}>
            <VideoThumb video={video} />
            <span className="sdocs-vrow-text">
              <span className="sdocs-vrow-kicker">Aula em vídeo</span>
              <strong>{video.title}</strong>
              <span>{video.caption}</span>
            </span>
          </button>
        ),
      )}
    </div>
  );
}

/** A série inteira: um player só e a lista das aulas; ao acabar uma, segue para a próxima. */
export function VideoPlaylist({ items }: { items: DocVideo[] }) {
  const [index, setIndex] = useState(0);
  const [started, setStarted] = useState(false);
  const video = items[index];
  const play = (next: number) => {
    setIndex(next);
    setStarted(true);
  };
  return (
    <div className="sdocs-playlist">
      <figure className="sdocs-vplayer">
        <video
          key={video.src}
          src={video.src}
          poster={video.poster}
          controls
          autoPlay={started}
          preload="none"
          playsInline
          onEnded={() => index < items.length - 1 && play(index + 1)}
        />
        <figcaption><strong>{index + 1}. {video.title}</strong><span>{video.caption}</span></figcaption>
      </figure>
      <ol className="sdocs-playlist-list">
        {items.map((item, i) => (
          <li key={item.src}>
            <button type="button" className={i === index ? 'is-active' : ''} aria-current={i === index} onClick={() => play(i)}>
              <span className="sdocs-playlist-num">{i + 1}</span>
              <span className="sdocs-playlist-title">{item.title}</span>
              <span className="sdocs-playlist-time">{clock(item.seconds)}</span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}
