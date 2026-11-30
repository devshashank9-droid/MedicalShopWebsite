import { PHARMACY_CONFIG } from "@/data/pharmacyData";

export function getStoreLiveStatus(): {
  isOpen: boolean;
  statusLabel: string;
  subText: string;
} {
  const now = new Date();
  const istString = now.toLocaleString("en-US", { timeZone: "Asia/Kolkata" });
  const istDate = new Date(istString);
  const currentHour = istDate.getHours();

  const isOpen =
    currentHour >= PHARMACY_CONFIG.openHour &&
    currentHour < PHARMACY_CONFIG.closeHour;

  const formatHour = (h: number) => {
    const period = h >= 12 ? "PM" : "AM";
    const hour12 = h % 12 === 0 ? 12 : h % 12;
    return `${hour12}:00 ${period}`;
  };

  if (isOpen) {
    return {
      isOpen: true,
      statusLabel: "WE ARE OPEN",
      subText: `Open today until ${formatHour(PHARMACY_CONFIG.closeHour)} IST`,
    };
  }

  return {
    isOpen: false,
    statusLabel: "WE ARE CLOSED",
    subText: `Opens at ${formatHour(PHARMACY_CONFIG.openHour)} IST • WhatsApp active 24/7`,
  };
}

export function getSymptomInquiryUrl(params: {
  problem: string;
  medicineName?: string;
}): string {
  const cleanNumber = PHARMACY_CONFIG.whatsappNumber.replace(/\D/g, "");
  const message = params.medicineName
    ? `Hello ${PHARMACY_CONFIG.name}, is *${params.medicineName}* (for ${params.problem}) available in stock right now?`
    : `Hello ${PHARMACY_CONFIG.name}, I need medicine advice/availability for *${params.problem}*.`;

  return `https://wa.me/${cleanNumber}?text=${encodeURIComponent(message)}`;
}

async function compressImageIfNeeded(file: File): Promise<Blob | File> {
  if (!file.type.startsWith("image/") || file.size <= 350 * 1024) {
    return file;
  }

  return new Promise((resolve) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const maxDimension = 1400;
      let { width, height } = img;

      if (width > maxDimension || height > maxDimension) {
        if (width > height) {
          height = Math.round((height * maxDimension) / width);
          width = maxDimension;
        } else {
          width = Math.round((width * maxDimension) / height);
          height = maxDimension;
        }
      }

      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");

      if (!ctx) {
        resolve(file);
        return;
      }

      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob(
        (blob) => {
          resolve(blob || file);
        },
        "image/jpeg",
        0.8,
      );
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };

    img.src = objectUrl;
  });
}

async function uploadPrescriptionToCloudinary(
  file: File,
): Promise<string | null> {
  const cloudName = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
  const uploadPreset = process.env.NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET;

  if (!cloudName || !uploadPreset) return null;

  try {
    const optimizedFile = await compressImageIfNeeded(file);
    const formData = new FormData();
    formData.append("file", optimizedFile, file.name);
    formData.append("upload_preset", uploadPreset);

    const response = await fetch(
      `https://api.cloudinary.com/v1_1/${cloudName}/auto/upload`,
      {
        method: "POST",
        body: formData,
      },
    );

    if (!response.ok) return null;
    const data = await response.json();
    return data.secure_url || null;
  } catch (err) {
    console.error("Cloudinary upload failed:", err);
    return null;
  }
}

export async function shareOrOpenWhatsAppPrescription(params: {
  customerName: string;
  villageOrAddress: string;
  notes?: string;
  file?: File | null;
}): Promise<"uploaded_link" | "opened_link"> {
  const cleanNumber = PHARMACY_CONFIG.whatsappNumber.replace(/\D/g, "");
  const formattedNumber =
    cleanNumber.length === 10 ? `91${cleanNumber}` : cleanNumber;

  let prescriptionUrl: string | null = null;
  if (params.file) {
    prescriptionUrl = await uploadPrescriptionToCloudinary(params.file);
  }

  const message = [
    `*Prescription Order - ${PHARMACY_CONFIG.name}*`,
    `• *Name:* ${params.customerName || "Customer"}`,
    `• *Village / Address:* ${params.villageOrAddress || "Patepur area"}`,
    params.notes ? `• *Medicine / Notes:* ${params.notes}` : "",
    prescriptionUrl
      ? `• *Prescription Photo:* ${prescriptionUrl}`
      : params.file
        ? `• _(Attaching prescription file "${params.file.name}" in chat)_`
        : `• _(Attaching prescription photo in chat)_`,
  ]
    .filter(Boolean)
    .join("\n");

  const waUrl = `https://wa.me/${formattedNumber}?text=${encodeURIComponent(
    message,
  )}`;

  window.location.href = waUrl;
  return prescriptionUrl ? "uploaded_link" : "opened_link";
}
