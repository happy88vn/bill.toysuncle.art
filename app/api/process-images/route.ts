export const dynamic = 'force-dynamic';

import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { downloadDriveImage } from '@/lib/drive-files';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { XMLParser } from 'fast-xml-parser';
import { SYSTEM_PROMPT, prepareBill, parseAiJson } from '@/lib/bill-lines';

// OpenRouter (OpenAI-compatible). Model doc bill mac dinh: Gemini Pro
// (OCR goc tot nhat cho anh chup hoa don + da ngon ngu + chi phi thap).
// Doi 1 dong env OPENROUTER_MODEL la sang Claude/GPT neu muon.
const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';
const OPENROUTER_MODEL = process.env.OPENROUTER_MODEL || 'google/gemini-2.5-pro';

// ===== Vietcombank Exchange Rates (reuse logic from exchange-rate API) =====
const VCB_URL = 'https://portal.vietcombank.com.vn/Usercontrols/TVPortal.TyGia/pXML.aspx';
let cachedRates: Record<string, number> | null = null;
let cacheTimestamp = 0;
const CACHE_TTL = 30 * 60 * 1000;

const FALLBACK_RATES: Record<string, number> = {
  VND: 1, USD: 25500, CNY: 3500, EUR: 27500, GBP: 32000, JPY: 170,
  AUD: 16500, CAD: 18500, CHF: 28000, DKK: 3700, HKD: 3250,
  INR: 305, KRW: 18.5, KWD: 82500, MYR: 5700, NOK: 2400,
  RUB: 280, SAR: 6800, SEK: 2450, SGD: 19000, THB: 720,
};

async function getExchangeRates(): Promise<{ rates: Record<string, number>; source: string }> {
  const now = Date.now();
  if (cachedRates && (now - cacheTimestamp) < CACHE_TTL) {
    return { rates: cachedRates, source: 'vietcombank_cached' };
  }
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    const res = await fetch(VCB_URL, { signal: controller.signal });
    clearTimeout(timeout);
    if (!res.ok) throw new Error(`VCB API returned ${res.status}`);
    const xml = await res.text();
    const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '' });
    const json = parser.parse(xml);
    const exrateList = json?.ExrateList?.Exrate;
    if (!exrateList) throw new Error('Invalid VCB XML structure');
    const rates: Record<string, number> = { VND: 1 };
    const items = Array.isArray(exrateList) ? exrateList : [exrateList];
    for (const item of items) {
      const code = (item.CurrencyCode || '').trim();
      const transferStr = (item.Transfer || item.Sell || '').toString().replace(/,/g, '');
      const rate = parseFloat(transferStr);
      if (code && !isNaN(rate) && rate > 0) {
        rates[code] = rate;
      }
    }
    cachedRates = rates;
    cacheTimestamp = now;
    return { rates, source: 'vietcombank' };
  } catch (e: any) {
    console.error('VCB rate fetch error (using fallback):', e?.message);
    return { rates: FALLBACK_RATES, source: 'fallback' };
  }
}

export async function POST(request: NextRequest) {
  const encoder = new TextEncoder();

  const session = await getServerSession(authOptions);
  if (!session) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: { 'Content-Type': 'application/json' } });
  }

  const stream = new ReadableStream({
    async start(controller) {
      try {
        const body = await request.json();
        const { transactionId, images, userNotes, recordIds } = body;

        if (!transactionId || !images || images.length === 0) {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify({ status: 'error', message: 'transactionId và images là bắt buộc' })}\n\n`));
          controller.close();
          return;
        }

        // Pre-fetch exchange rates once for the whole batch
        const { rates, source: rateSource } = await getExchangeRates();
        console.log('Exchange rates fetched from:', rateSource);

        // Collect saved data IDs for batch logic
        const allSavedItems: any[] = [];
        let firstChungTuMuaHang: string | null = null;

        for (let i = 0; i < images.length; i++) {
          const image = images[i];
          const { driveLink } = image;
          const noteForImage = userNotes?.[i] || '';
          const recordId = recordIds?.[i] || `REC${Date.now()}`;

          controller.enqueue(encoder.encode(`data: ${JSON.stringify({ status: 'processing', current: i + 1, total: images.length, message: `Đang xử lý ảnh ${i + 1}/${images.length}...` })}\n\n`));

          try {
            // Tai anh tu Google Drive (anh da duoc upload len Drive o buoc truoc).
            const { base64: base64Image, mime: imageMime } = await downloadDriveImage(driveLink);

            const userMessage = noteForImage
              ? `Ghi chú từ người dùng: "${noteForImage}"\n\nHãy phân tích hình ảnh kết hợp với ghi chú trên để trích xuất dữ liệu tài chính. Trả về JSON Array.`
              : 'Hãy phân tích hình ảnh này để trích xuất dữ liệu tài chính. Trả về JSON Array.';

            const apiResponse = await fetch(OPENROUTER_URL, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${process.env.OPENROUTER_API_KEY}`,
                'HTTP-Referer': process.env.NEXTAUTH_URL || 'https://bill.toysuncle.art',
                'X-Title': 'Toys Uncle Bill Tracker'
              },
              body: JSON.stringify({
                model: OPENROUTER_MODEL,
                messages: [
                  { role: 'system', content: SYSTEM_PROMPT },
                  {
                    role: 'user',
                    content: [
                      { type: 'text', text: userMessage },
                      {
                        type: 'image_url',
                        image_url: { url: `data:${imageMime};base64,${base64Image}` }
                      }
                    ]
                  }
                ],
                stream: true,
                // gemini-2.5-pro la model "thinking": phai chua DU token cho ca phan suy luan
                // + JSON output, neu khong se tra JSON RONG/CUT ("Unexpected end of JSON input").
                // Giam suy luan (reasoning low) + noi rong token de chac chan co JSON.
                max_tokens: 8000,
                reasoning: { effort: 'low' }
              })
            });

            if (!apiResponse.ok) {
              const errorText = await apiResponse.text();
              console.error('LLM API error:', errorText);
              let errorDetail = `LLM API error ${apiResponse.status}`;
              try {
                const errJson = JSON.parse(errorText);
                errorDetail = errJson?.error || errJson?.message || errorDetail;
              } catch { errorDetail = errorText?.substring(0, 200) || errorDetail; }
              throw new Error(errorDetail);
            }

            const reader = apiResponse.body?.getReader();
            if (!reader) throw new Error('No response body');

            const decoder = new TextDecoder();
            let buffer = '';
            let partialRead = '';
            let finishReason = '';

            while (true) {
              const { done, value } = await reader.read();
              if (done) break;
              partialRead += decoder.decode(value, { stream: true });
              let lines = partialRead.split('\n');
              partialRead = lines.pop() || '';
              for (const line of lines) {
                if (line.startsWith('data: ')) {
                  const data = line.slice(6).trim();
                  if (data === '[DONE]') break;
                  try {
                    const parsed = JSON.parse(data);
                    const content = parsed?.choices?.[0]?.delta?.content || parsed?.choices?.[0]?.message?.content || '';
                    buffer += content;
                    if (parsed?.choices?.[0]?.finish_reason) finishReason = parsed.choices[0].finish_reason;
                  } catch (e) { /* skip */ }
                }
              }
            }

            console.log('AI result:', buffer.substring(0, 500), '| finish_reason:', finishReason);

            if (!buffer || buffer.trim().length === 0) {
              // Buffer rong thuong do model thinking ngon het token truoc khi xuat JSON.
              const hint = finishReason === 'length' ? ' (AI nghĩ quá nhiều, hết token — thử lại)' : '';
              throw new Error(`AI không trả về kết quả${hint}`);
            }

            const parsedResult: any = parseAiJson(buffer, finishReason);

            // Ensure result is always an array
            const lineItems: any[] = Array.isArray(parsedResult) ? parsedResult : [parsedResult];

            // Process each line item and create separate DB records
            const savedItemsForThisImage: any[] = [];

            const mapped = prepareBill(lineItems, rates);

            for (let j = 0; j < lineItems.length; j++) {
              const item = lineItems[j];

              const {
                ngayChi, phanBo, chungTuChi: chungTuMuaHangVal, dienGiai, vnd: tongBillVnd, usd: usdVal, rmb: rmbVal,
                soTienGoc: storedSoTienGoc, soTienGocRaw, loaiTien, soLuongHang: soLuongHangRaw, donGia: donGiaVal,
                ngayNhanHang: ngayNhanHangRaw, nguoiChi, phanLoai, maChiPhi,
              } = mapped.mapItem(item, j);

              if (i === 0 && j === 0) {
                firstChungTuMuaHang = chungTuMuaHangVal;
              }

              // Record ID: append suffix for multi-line items from same image
              const itemRecordId = lineItems.length > 1 ? `${recordId}-${j + 1}` : recordId;

              console.log('Saving line item:', { itemRecordId, dienGiai, soTienGoc: soTienGocRaw, loaiTien, tongBillVnd });

              let savedData;
              try {
                savedData = await prisma.extractedData.create({
                  data: {
                    transactionId,
                    imageUrl: driveLink,
                    cloudStoragePath: '',
                    isPublic: false,
                    ngayChi,
                    phanBo,
                    chungTuChi: chungTuMuaHangVal,
                    dienGiai,
                    vnd: tongBillVnd || '0',
                    usd: usdVal,
                    rmb: rmbVal,
                    soTienGoc: storedSoTienGoc,
                    loaiTien,
                    nguonChiPhi: 'Internal',
                    soLuongHang: soLuongHangRaw,
                    donGia: donGiaVal,
                    ngayNhanHang: ngayNhanHangRaw,
                    nguoiChi,
                    phanLoai,
                    maChiPhi,
                    linkChungTu: driveLink || null,
                    trangThai: 'Chờ duyệt',
                    recordId: itemRecordId,
                    rawData: JSON.stringify(item),
                    status: 'pending'
                  }
                });
              } catch (prismaErr: any) {
                console.error('Prisma create error:', prismaErr?.message, prismaErr?.meta || '');
                throw new Error(`Lỗi lưu DB: ${prismaErr?.message?.substring(0, 150) || 'Prisma validation error'}`);
              }

              savedItemsForThisImage.push(savedData);
              allSavedItems.push(savedData);
            }

            // Increment processedImages by 1 per image (not per line item)
            await prisma.transaction.update({
              where: { id: transactionId },
              data: { processedImages: { increment: 1 } }
            });

            // Send completed_items (array) for this image
            controller.enqueue(encoder.encode(`data: ${JSON.stringify({
              status: 'completed_items',
              current: i + 1,
              total: images.length,
              data: savedItemsForThisImage.map(d => ({
                ...d,
                exchangeRates: { rates, source: rateSource },
              }))
            })}\n\n`));

          } catch (error: any) {
            const errMsg = error?.message || 'Unknown error';
            console.error(`Error processing image ${i + 1}:`, errMsg);
            controller.enqueue(encoder.encode(`data: ${JSON.stringify({
              status: 'error_image',
              current: i + 1,
              message: `Ảnh ${i + 1}: ${errMsg}`
            })}\n\n`));
          }
        }

        // Batch logic: apply first image's ChungTuMuaHang to all subsequent items
        if (images.length > 1 && firstChungTuMuaHang && firstChungTuMuaHang !== 'Không có') {
          for (let k = 0; k < allSavedItems.length; k++) {
            const item = allSavedItems[k];
            if (k > 0 && item?.id) {
              try {
                await prisma.extractedData.update({
                  where: { id: item.id },
                  data: { chungTuChi: firstChungTuMuaHang }
                });
              } catch (e) {
                console.error(`Batch update ChungTuMuaHang for id=${item.id} failed:`, e);
              }
            }
          }
          controller.enqueue(encoder.encode(`data: ${JSON.stringify({
            status: 'batch_update',
            chungTuMuaHang: firstChungTuMuaHang,
            message: `Đã áp dụng Chứng từ mua hàng "${firstChungTuMuaHang}" cho tất cả items trong batch`
          })}\n\n`));
        }

        await prisma.transaction.update({
          where: { id: transactionId },
          data: { status: 'completed' }
        });

        controller.enqueue(encoder.encode(`data: ${JSON.stringify({ status: 'completed', message: 'Hoàn thành xử lý tất cả ảnh' })}\n\n`));
        controller.enqueue(encoder.encode('data: [DONE]\n\n'));
      } catch (error: any) {
        console.error('Process images error:', error);
        controller.enqueue(encoder.encode(`data: ${JSON.stringify({ status: 'error', message: error?.message || 'Lỗi xử lý' })}\n\n`));
      } finally {
        controller.close();
      }
    }
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive'
    }
  });
}