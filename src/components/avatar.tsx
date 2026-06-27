import { Bot, UserRound } from "lucide-react";

type AvatarProps = {
  name: string;
  image?: string | null;
  color?: string;
  kind?: "human" | "bot";
  size?: "sm" | "md" | "lg";
};

function initials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

export function Avatar({ name, image, color = "#1976d2", kind = "human", size = "md" }: AvatarProps) {
  const className = `avatar avatar-${size}`;

  if (kind === "bot" || image === "robot") {
    return (
      <span className={`${className} robotAvatar`} style={{ borderColor: color }}>
        <Bot size={size === "lg" ? 30 : 20} />
      </span>
    );
  }

  if (image) {
    return (
      <span className={className} style={{ borderColor: color }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={image} alt="" />
      </span>
    );
  }

  const text = initials(name);

  return (
    <span className={className} style={{ borderColor: color }}>
      {text || <UserRound size={size === "lg" ? 28 : 18} />}
    </span>
  );
}
