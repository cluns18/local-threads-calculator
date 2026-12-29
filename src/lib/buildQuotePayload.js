// Builds the one request body the Finalize step posts to the OBG mail service
// (obg-mail-api, POST /api/send_quote). FinalQuote.jsx sends exactly what this returns,
// and scripts/lead-contract-test.mjs imports this same function, so the contract test
// posts the payload the live calculator ships rather than a hand-written copy of it.
// Plain JavaScript with no React and no Vite, so node can load it as shipped.
//
// Until 2026-12-28 the calculator built both emails' HTML in the browser and posted
// them, with their recipients, to its own Gmail function (netlify/functions/send-quote.cjs).
// That function would send any HTML to any To, Cc and Bcc list as
// olivebranchgrowth@gmail.com, so anyone could mail anything in our name. Now the browser
// sends only the facts. The mail service picks the recipients from Local Threads' kit
// (obg-mail-api shops/localthreads.json: To Candice, Cc Ryan, the same list as the quote
// form), builds both emails itself and sends them.
import SHOP_CONFIG from '../config/shop.js';

export const DEFAULT_QUOTE_ENDPOINT = 'https://obg-mail-api.vercel.app/api/send_quote';

const SERVICE = { screenPrinting: 'Screen Printing', embroidery: 'Embroidery', patches: 'Patches' };
// The names PatchTypeSelect.jsx shows.
const PATCH_NAME = {
    embroidered: 'Embroidered Patches', printed: 'Printed Patches',
    leather: 'Leather Patches', leatherette: 'Leatherette Patches',
};

// One artwork value: the file's URL, or a plain sentence saying why there is no file, so a
// failed upload is never silently lost.
const artworkValue = (artwork) => {
    if (artwork && !artwork.startsWith('pending:')) return artwork;
    if (artwork) return `Upload did not complete. User selected file: ${artwork.slice('pending:'.length)}`;
    return 'No file uploaded';
};
const isURL = (v) => /^https?:\/\//i.test(v || '');

export function buildQuotePayload(q) {
    const {
        formData, selectedProject, selectedGarmentType, selectedModel, selectedGarment,
        selectedColor, selectedArtwork, artworkDescription, selectedLocation,
        locationColorCounts, locationThreadCounts, printLocations,
        selectedPatchType, selectedPatchSize, sizeBreakdown, quantity, pricePerItem, totalPrice,
    } = q;

    const isPatch = selectedProject === 'patches';
    const isScreenPrint = selectedProject === 'screenPrinting';
    const service = SERVICE[selectedProject] || 'Custom Apparel';
    const garmentType = selectedGarmentType?.name || '';

    // Catalog styles are labelled by brand and number ("Richardson 112"), which is precise
    // but says nothing about the garment, so S&S's product name rides along. A patch job has
    // no garment, and the mail service refuses a quote without one, so it names the patch.
    const baseLabel = selectedModel || garmentType
        || (isPatch ? `${PATCH_NAME[selectedPatchType] || 'Custom Patches'} (${selectedPatchSize || 'size not chosen'})` : 'Custom apparel');
    const garmentLabel = selectedGarment?.fromCatalog && selectedGarment.title
        ? `${baseLabel} · ${selectedGarment.title}`
        : baseLabel;
    const locationList = selectedLocation?.length > 0 ? selectedLocation.join(', ') : '';

    const inkDetails = isScreenPrint
        ? Object.entries(locationColorCounts || {})
            .map(([loc, count]) => `${loc}: ${count} color${count !== 1 ? 's' : ''}`)
            .join(', ') || 'Standard'
        : selectedProject === 'embroidery'
        ? Object.entries(locationThreadCounts || {})
            .map(([loc, count]) => `${loc}: ${Number(count).toLocaleString()} stitches`)
            .join(', ') || 'Standard'
        : `${selectedPatchType} - ${selectedPatchSize}`;

    const sizeBreakdownString = sizeBreakdown
        ? Object.entries(sizeBreakdown)
            .filter(([, n]) => n > 0)
            .map(([size, n]) => `${size} × ${n}`)
            .join('&nbsp;&nbsp;·&nbsp;&nbsp;') || 'Not specified - confirm sizes with customer'
        : 'N/A (one size)';

    const garmentShade = selectedColor
        ? (selectedColor.underbase === 0 ? 'Light' : 'Dark')
        : null;
    // The shade sets the underbase, so it matters on a screen print and nowhere else.
    const colorName = selectedColor?.name
        ? `${selectedColor.name}${isScreenPrint && garmentShade ? ` (${garmentShade.toLowerCase()} garment)` : ''}`
        : 'N/A';

    // Garment jobs carry artwork per print location (front, back, sleeve), each with its own
    // file and notes, so the art team never has to guess which file goes where. Patches
    // still send one file.
    const artworkByLocation = isPatch
        ? []
        : (printLocations || []).map((l) => ({
            location: l.name,
            file: artworkValue(l.artwork),
            description: (l.description || '').trim(),
        }));
    const firstFile = isPatch
        ? artworkValue(selectedArtwork)
        : (artworkByLocation.find((a) => isURL(a.file))?.file
            || artworkByLocation.find((a) => a.file !== 'No file uploaded')?.file || 'No file uploaded');
    // The mail service reads these openings: "Uploaded: <url>" is a file it links as
    // Download Artwork (our Firebase bucket only) and tells the customer we have it.
    const artworkStatus = isURL(firstFile)
        ? `Uploaded: ${firstFile}`
        : firstFile.startsWith('Upload did not complete')
            ? `Upload incomplete: ${firstFile.replace(/^.*User selected file: /, '')}`
            : 'No file uploaded';

    // Shop-only notes (the quote email shows these on the shop's copy, never the
    // customer's): every location's file and notes, then the underbase flag. A file in our
    // upload bucket comes out as a link, anything else as text.
    const locationLines = artworkByLocation.map((a) => {
        const file = isURL(a.file) ? `<a href="${a.file}">${a.location} artwork</a>` : `${a.location}: ${a.file}`;
        return a.description ? `${file} - ${a.description}` : file;
    });
    const shopNotes = [
        ...(isPatch ? [artworkDescription || 'No description provided'] : locationLines),
        isScreenPrint && garmentShade === 'Dark' ? 'Underbase: yes, white underbase layer on a dark garment, priced in.' : null,
        isScreenPrint && garmentShade === 'Light' ? 'Underbase: no (light garment).' : null,
    ].filter(Boolean).join('<br>') || 'No description provided';

    return {
        shop_id: SHOP_CONFIG.shop_id,
        customer: {
            name: formData.name,
            email: formData.email,
            company: formData.company || 'N/A',
            phone: formData.phone,
        },
        quote: {
            project: garmentType && garmentType !== garmentLabel ? `${service} - ${garmentType}` : service,
            garment_name: garmentLabel,
            color: colorName,
            locations: locationList || 'None',
            ink_details: inkDetails,
            special_inks: 'None',
            size_breakdown: sizeBreakdownString,
            quantity,
            price_per_item: pricePerItem.toFixed(2),
            total_price: totalPrice.toFixed(2),
            artwork_status: artworkStatus,
            artwork_description: shopNotes,
        },
    };
}
