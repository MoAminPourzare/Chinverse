"use client";

import Image from "next/image";
import { Dialog, DialogDescription, DialogPanel, DialogTitle } from "@headlessui/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ImageIcon, Loader2, Minus, Plus, RotateCcw, X } from "lucide-react";
import { cn } from "@/lib/cn";

interface ImageAdjustModalProps {
    file: File | null;
    isOpen: boolean;
    title?: string;
    aspectRatio?: number;
    frameClassName?: string;
    fitMode?: "cover" | "contain";
    outputType?: "image/jpeg" | "image/png" | "image/webp";
    outputQuality?: number;
    onCancel: () => void;
    onConfirm: (file: File, previewUrl: string) => void;
}

type DragState = {
    pointerId: number;
    startX: number;
    startY: number;
    startOffsetX: number;
    startOffsetY: number;
};

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

export default function ImageAdjustModal({
    file,
    isOpen,
    title = "تنظیم تصویر",
    aspectRatio = 1,
    frameClassName,
    fitMode = "cover",
    outputType = "image/jpeg",
    outputQuality = 0.92,
    onCancel,
    onConfirm,
}: ImageAdjustModalProps) {
    const imageRef = useRef<HTMLImageElement>(null);
    const dragRef = useRef<DragState | null>(null);
    const [frameElement, setFrameElement] = useState<HTMLDivElement | null>(null);
    const [imageUrl, setImageUrl] = useState<string | null>(null);
    const [imageSize, setImageSize] = useState({ width: 0, height: 0 });
    const [frameSize, setFrameSize] = useState({ width: 0, height: 0 });
    const [zoom, setZoom] = useState(1);
    const [relativeOffset, setRelativeOffset] = useState({ x: 0, y: 0 });
    const [isSaving, setIsSaving] = useState(false);

    const outputExtension = useMemo(() => {
        if (outputType === "image/png") return "png";
        if (outputType === "image/webp") return "webp";
        return "jpg";
    }, [outputType]);

    useEffect(() => {
        if (!file || !isOpen) {
            setImageUrl(null);
            return;
        }

        const url = URL.createObjectURL(file);
        setImageUrl(url);
        setZoom(1);
        setRelativeOffset({ x: 0, y: 0 });
        setImageSize({ width: 0, height: 0 });

        return () => URL.revokeObjectURL(url);
    }, [file, isOpen]);

    useEffect(() => {
        if (!frameElement) return;

        const updateFrameSize = () => {
            setFrameSize({ width: frameElement.clientWidth, height: frameElement.clientHeight });
        };

        updateFrameSize();
        const resizeObserver = typeof ResizeObserver !== "undefined" ? new ResizeObserver(updateFrameSize) : null;
        resizeObserver?.observe(frameElement);
        window.addEventListener("resize", updateFrameSize);

        return () => {
            resizeObserver?.disconnect();
            window.removeEventListener("resize", updateFrameSize);
        };
    }, [frameElement]);

    if (!isOpen || !file || !imageUrl) return null;

    const frame = { width: frameSize.width || 1, height: frameSize.height || 1 };
    const offset = { x: relativeOffset.x * frame.width, y: relativeOffset.y * frame.width };
    const setOffset = ({ x, y }: { x: number; y: number }) => {
        setRelativeOffset({ x: x / frame.width, y: y / frame.width });
    };

    const getBaseScale = () => {
        if (!imageSize.width || !imageSize.height) return 1;
        const scaleX = frame.width / imageSize.width;
        const scaleY = frame.height / imageSize.height;
        return fitMode === "contain" ? Math.min(scaleX, scaleY) : Math.max(scaleX, scaleY);
    };

    const constrainOffset = (nextOffset: { x: number; y: number }, nextZoom = zoom) => {
        const baseScale = getBaseScale();
        const renderedWidth = imageSize.width * baseScale * nextZoom;
        const renderedHeight = imageSize.height * baseScale * nextZoom;
        const maxX = Math.max((renderedWidth - frame.width) / 2, 0);
        const maxY = Math.max((renderedHeight - frame.height) / 2, 0);

        return {
            x: clamp(nextOffset.x, -maxX, maxX),
            y: clamp(nextOffset.y, -maxY, maxY),
        };
    };

    const updateZoom = (nextZoom: number) => {
        const normalizedZoom = clamp(nextZoom, 1, 3);
        setZoom(normalizedZoom);
        setOffset(constrainOffset(offset, normalizedZoom));
    };

    const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        dragRef.current = {
            pointerId: event.pointerId,
            startX: event.clientX,
            startY: event.clientY,
            startOffsetX: offset.x,
            startOffsetY: offset.y,
        };
    };

    const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
        const drag = dragRef.current;
        if (!drag || drag.pointerId !== event.pointerId) return;

        const nextOffset = {
            x: drag.startOffsetX + event.clientX - drag.startX,
            y: drag.startOffsetY + event.clientY - drag.startY,
        };
        setOffset(constrainOffset(nextOffset));
    };

    const handlePointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
        if (dragRef.current?.pointerId === event.pointerId) {
            dragRef.current = null;
        }
    };

    const handleImageLoad = (event: React.SyntheticEvent<HTMLImageElement>) => {
        const target = event.currentTarget;
        setImageSize({
            width: target.naturalWidth,
            height: target.naturalHeight,
        });
        setOffset({ x: 0, y: 0 });
        setZoom(1);
    };

    const resetAdjustments = () => {
        setZoom(1);
        setOffset({ x: 0, y: 0 });
    };

    const handleConfirm = async () => {
        const image = imageRef.current;
        if (!image || !imageSize.width || !imageSize.height || !frameSize.width || !frameSize.height) return;

        setIsSaving(true);
        try {
            const outputWidth = aspectRatio >= 1 ? 1400 : Math.round(1400 * aspectRatio);
            const outputHeight = Math.round(outputWidth / aspectRatio);
            const canvas = document.createElement("canvas");
            canvas.width = outputWidth;
            canvas.height = outputHeight;

            const context = canvas.getContext("2d");
            if (!context) return;

            const baseScale = getBaseScale();
            const totalScale = baseScale * zoom;

            context.fillStyle = "#ffffff";
            context.fillRect(0, 0, outputWidth, outputHeight);

            if (fitMode === "contain") {
                const frameToCanvasScale = outputWidth / frame.width;
                const drawWidth = imageSize.width * totalScale * frameToCanvasScale;
                const drawHeight = imageSize.height * totalScale * frameToCanvasScale;
                const drawX = (outputWidth - drawWidth) / 2 + offset.x * frameToCanvasScale;
                const drawY = (outputHeight - drawHeight) / 2 + offset.y * frameToCanvasScale;

                context.drawImage(image, drawX, drawY, drawWidth, drawHeight);
                const blob = await new Promise<Blob | null>((resolve) => {
                    canvas.toBlob(resolve, outputType, outputQuality);
                });
                if (!blob) return;

                const originalName = file.name.replace(/\.[^.]+$/, "");
                const adjustedFile = new File([blob], `${originalName}-adjusted.${outputExtension}`, {
                    type: outputType,
                    lastModified: Date.now(),
                });
                const previewUrl = canvas.toDataURL(outputType, outputQuality);
                onConfirm(adjustedFile, previewUrl);
                return;
            }

            const visibleWidthInSource = frame.width / totalScale;
            const visibleHeightInSource = frame.height / totalScale;
            const sourceCenterX = imageSize.width / 2 - offset.x / totalScale;
            const sourceCenterY = imageSize.height / 2 - offset.y / totalScale;
            const sourceX = clamp(sourceCenterX - visibleWidthInSource / 2, 0, imageSize.width - visibleWidthInSource);
            const sourceY = clamp(sourceCenterY - visibleHeightInSource / 2, 0, imageSize.height - visibleHeightInSource);

            context.drawImage(
                image,
                sourceX,
                sourceY,
                visibleWidthInSource,
                visibleHeightInSource,
                0,
                0,
                outputWidth,
                outputHeight,
            );

            const blob = await new Promise<Blob | null>((resolve) => {
                canvas.toBlob(resolve, outputType, outputQuality);
            });
            if (!blob) return;

            const originalName = file.name.replace(/\.[^.]+$/, "");
            const croppedFile = new File([blob], `${originalName}-adjusted.${outputExtension}`, {
                type: outputType,
                lastModified: Date.now(),
            });
            const previewUrl = canvas.toDataURL(outputType, outputQuality);
            onConfirm(croppedFile, previewUrl);
        } finally {
            setIsSaving(false);
        }
    };

    const baseScale = getBaseScale();
    const renderedWidth = Math.max(1, imageSize.width * baseScale * zoom);
    const renderedHeight = Math.max(1, imageSize.height * baseScale * zoom);

    return (
        <Dialog open={isOpen} onClose={onCancel} data-image-adjust-dialog className="absolute inset-0 z-[180] flex items-center justify-center p-3" dir="rtl">
            <div className="modal-backdrop-motion absolute inset-0 bg-slate-950/45 backdrop-blur-sm" aria-hidden="true" />
            <DialogPanel className="modal-panel-motion flex h-full max-h-[37rem] min-h-0 w-full max-w-md flex-col overflow-hidden rounded-[24px] bg-[var(--app-surface-soft)] shadow-[0_24px_80px_rgba(15,23,42,0.24)]">
                <div className="flex shrink-0 items-center justify-between gap-2 px-4 py-2">
                    <div>
                        <DialogTitle className="text-base font-black text-[var(--app-text)]">{title}</DialogTitle>
                        <DialogDescription className="mt-1 text-xs font-semibold text-[var(--app-text-muted)]">عکس را جابه‌جا کن، زوم کن و کادر نهایی را تنظیم کن.</DialogDescription>
                    </div>
                    <button
                        type="button"
                        onClick={onCancel}
                        className="flex shrink-0 items-center justify-center rounded-full bg-[var(--app-surface)] text-[var(--app-text-muted)] transition hover:text-[var(--app-text)]"
                        aria-label="بستن"
                    >
                        <X size={19} />
                    </button>
                </div>

                <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-2">
                    <div
                        ref={setFrameElement}
                        onPointerDown={handlePointerDown}
                        onPointerMove={handlePointerMove}
                        onPointerUp={handlePointerUp}
                        onPointerCancel={handlePointerUp}
                        className={cn(
                            "relative mx-auto w-full touch-none select-none overflow-hidden rounded-[22px] bg-white shadow-inner ring-2 ring-[#155aa6]",
                            frameClassName,
                        )}
                        style={{ aspectRatio, maxWidth: `max(128px, calc((var(--app-visual-height) - 17rem) * ${aspectRatio}))` }}
                    >
                        <Image
                            ref={imageRef}
                            src={imageUrl}
                            alt="تنظیم تصویر"
                            width={Math.round(renderedWidth)}
                            height={Math.round(renderedHeight)}
                            className="pointer-events-none absolute left-1/2 top-1/2 max-w-none select-none"
                            style={{
                                width: `${renderedWidth}px`,
                                height: `${renderedHeight}px`,
                                transform: `translate(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px))`,
                                transformOrigin: "center",
                            }}
                            onLoad={handleImageLoad}
                            unoptimized
                        />
                        <div className="pointer-events-none absolute inset-0 ring-1 ring-inset ring-white/35" />
                        <div className="pointer-events-none absolute inset-3 rounded-[18px] border border-white/70" />
                    </div>

                    <div className="mt-3 rounded-[20px] border border-[var(--app-border)] bg-[var(--app-surface)] px-2 py-1 shadow-sm">
                        <div className="flex items-center justify-between gap-3">
                            <button
                                type="button"
                                onClick={() => updateZoom(zoom - 0.1)}
                                className="flex shrink-0 items-center justify-center rounded-2xl text-[var(--app-text-muted)] transition hover:bg-[var(--app-surface-soft)]"
                                aria-label="کوچک کردن"
                            >
                                <Minus size={18} />
                            </button>
                            <input
                                type="range"
                                min={1}
                                max={3}
                                step={0.01}
                                value={zoom}
                                onChange={(event) => updateZoom(Number(event.target.value))}
                                className="h-1 min-w-0 flex-1 accent-[#155aa6]"
                                aria-label="زوم تصویر"
                            />
                            <button
                                type="button"
                                onClick={() => updateZoom(zoom + 0.1)}
                                className="flex shrink-0 items-center justify-center rounded-2xl text-[var(--app-text-muted)] transition hover:bg-[var(--app-surface-soft)]"
                                aria-label="بزرگ کردن"
                            >
                                <Plus size={18} />
                            </button>
                        </div>
                        <div className="flex items-center justify-between gap-2 px-2 text-xs font-bold text-[var(--app-text-muted)]">
                            <span className="inline-flex items-center gap-1.5">
                                <ImageIcon size={15} />
                                زوم {Math.round(zoom * 100)}٪
                            </span>
                            <button
                                type="button"
                                onClick={resetAdjustments}
                                className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 transition hover:bg-[var(--app-surface-soft)] hover:text-[var(--app-text)]"
                            >
                                <RotateCcw size={14} />
                                ریست
                            </button>
                        </div>
                    </div>
                </div>

                <div className="grid shrink-0 grid-cols-2 gap-3 border-t border-[var(--app-border)] bg-[var(--app-surface-soft)] px-4 py-2.5">
                    <button
                        type="button"
                        onClick={onCancel}
                        className="inline-flex items-center justify-center rounded-full bg-[var(--app-surface)] px-2 py-2 text-sm font-bold text-[var(--app-text-muted)] transition hover:bg-[var(--app-border)]"
                    >
                        لغو کردن
                    </button>
                    <button
                        type="button"
                        onClick={handleConfirm}
                        disabled={isSaving || !imageSize.width || !frameSize.width || !frameSize.height}
                        className="inline-flex items-center justify-center gap-2 rounded-full bg-[#155aa6] px-2 py-2 text-sm font-black text-white transition hover:bg-[#0f4e92] disabled:cursor-not-allowed disabled:bg-slate-300"
                    >
                        {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                        تأیید تصویر
                    </button>
                </div>
            </DialogPanel>
        </Dialog>
    );
}
