import React, { useState, useEffect, useMemo } from 'react';
import './App.css';
import { fetchPricing } from './utils/fetchPricing';
import { initAnalytics, trackFunnelStep } from './utils/analytics';
import IntroSlide from './pages/IntroSlide';
import GarmentTypeSelect from './pages/GarmentTypeSelect';
import GarmentModelSelect from './pages/GarmentModelSelect';
import PatchTypeSelect from './pages/PatchTypeSelect';
import PatchSizeSelect from './pages/PatchSizeSelect';
import ArtworkSelect from './pages/ArtworkSelect';
import PrintLocations, { hasArtwork } from './pages/PrintLocations';
import ColorSelect from './pages/ColorSelect';
import FinalQuote from './pages/FinalQuote';
import ThankYou from './pages/ThankYou';
import useReportHeight from './utils/useReportHeight';

function App() {
    const [pricingData, setPricingData] = useState(null);
    const [pricingError, setPricingError] = useState(false);
    const [currentSlide, setCurrentSlide] = useState('intro');
    const [slideHistory, setSlideHistory] = useState([]);
    const [selectedProject, setSelectedProject] = useState(null);
    const [selectedGarmentType, setSelectedGarmentType] = useState(null);
    const [selectedModel, setSelectedModel] = useState(null);
    const [selectedGarment, setSelectedGarment] = useState(null);
    const [selectedColor, setSelectedColor] = useState(null);
    const [selectedPatchType, setSelectedPatchType] = useState(null);
    const [selectedPatchSize, setSelectedPatchSize] = useState(null);
    const [selectedArtwork, setSelectedArtwork] = useState(null);
    const [artworkDescription, setArtworkDescription] = useState(null);
    // Garment jobs: one entry per print location, each with its own artwork and
    // its own ink colours or stitch level. Patches still use the single artwork
    // step above.
    const [printLocations, setPrintLocations] = useState([]);
    const isEmbroideryJob = selectedProject === 'embroidery';
    // The price engine and the quote emails read locations as a name list plus a
    // count per name. Memoized so the quote step does not re-price on every render.
    const selectedLocation = useMemo(() => printLocations.map((l) => l.name), [printLocations]);
    const locationColorCounts = useMemo(
        () => (isEmbroideryJob ? {} : Object.fromEntries(printLocations.map((l) => [l.name, l.colors]))),
        [printLocations, isEmbroideryJob]
    );
    const locationThreadCounts = useMemo(
        () => (isEmbroideryJob ? Object.fromEntries(printLocations.map((l) => [l.name, l.threads])) : {}),
        [printLocations, isEmbroideryJob]
    );
    const [finalQuote, setFinalQuote] = useState(null);
    const [hasError, setHasError] = useState(false);

    // The store page sizes the iframe to each step's real height (house resize protocol).
    useReportHeight(currentSlide);

    // Fetch pricing from Google Sheets on mount
    useEffect(() => {
        fetchPricing()
            .then(data => setPricingData(data))
            .catch(() => setPricingError(true));
    }, []);

    // Analytics: init once, then log every slide the user reaches so drop-off
    // between steps is measurable (funnel + Clarity heatmaps/replays).
    useEffect(() => {
        initAnalytics();
    }, []);
    useEffect(() => {
        trackFunnelStep(currentSlide);
    }, [currentSlide]);

    const handleNext = () => {
        let nextSlide = '';
        let isValid = true;

        if (currentSlide === 'intro' && !selectedProject) isValid = false;
        else if (currentSlide === 'garmentType' && !selectedGarmentType) isValid = false;
        else if (currentSlide === 'garmentModel' && !selectedModel) isValid = false;
        else if (currentSlide === 'patchType' && !selectedPatchType) isValid = false;
        else if (currentSlide === 'patchSize' && !selectedPatchSize) isValid = false;
        else if (currentSlide === 'colorSelect' && !selectedColor) isValid = false;
        else if (currentSlide === 'artworkSelect' && !(selectedArtwork || artworkDescription)) isValid = false;
        else if (currentSlide === 'printLocations' && !printLocations.some(hasArtwork)) isValid = false;

        if (!isValid) {
            setHasError(true);
            setTimeout(() => setHasError(false), 1000);
            return;
        }

        setHasError(false);

        // Determine next slide
        if (currentSlide === 'intro') {
            if (selectedProject === 'patches') nextSlide = 'patchType';
            else nextSlide = 'garmentType';
        }
        else if (currentSlide === 'garmentType') nextSlide = 'garmentModel';
        else if (currentSlide === 'garmentModel') {
            if (selectedGarment && selectedGarment.colors?.length) nextSlide = 'colorSelect';
            else nextSlide = 'printLocations';
        }
        else if (currentSlide === 'colorSelect') nextSlide = 'printLocations';
        else if (currentSlide === 'patchType') nextSlide = 'patchSize';
        else if (currentSlide === 'patchSize') nextSlide = 'artworkSelect';
        // Only patches reach the single artwork step now.
        else if (currentSlide === 'artworkSelect') nextSlide = 'finalQuote';
        else if (currentSlide === 'printLocations') nextSlide = 'finalQuote';
        else if (currentSlide === 'finalQuote') nextSlide = 'thankYou';

        if (nextSlide) {
            setSlideHistory([...slideHistory, currentSlide]);
            setCurrentSlide(nextSlide);
        }
    };

    const handlePrevious = () => {
        if (slideHistory.length > 0) {
            const previousSlide = slideHistory[slideHistory.length - 1];

            // Reset state when going back
            // A different garment type has different placements (no sleeve on a tee).
            if (previousSlide === 'garmentType') { setSelectedModel(null); setSelectedGarment(null); setSelectedColor(null); setPrintLocations([]); }
            if (previousSlide === 'garmentModel') { setSelectedColor(null); }
            if (previousSlide === 'intro') { setSelectedGarmentType(null); setSelectedPatchType(null); setPrintLocations([]); }

            const newHistory = slideHistory.slice(0, -1);
            setCurrentSlide(previousSlide);
            setSlideHistory(newHistory);
        }
    };

    useEffect(() => {
        const stepMap = {
            intro: '1 - Project Type',
            garmentType: '2 - Garment Type',
            garmentModel: '3 - Garment Select',
            patchType: '2 - Patch Type',
            patchSize: '3 - Patch Size',
            colorSelect: '5 - Color',
            artworkSelect: '6 - Artwork',
            printLocations: '6 - Artwork & Locations',
            finalQuote: '7 - Quote',
            thankYou: '8 - Confirmation'
        };

        window.parent.postMessage(
            {
                event: 'calculator_slide_view',
                calcSlideName: currentSlide,
                calcStepName: stepMap[currentSlide] || currentSlide,
            },
            '*'
        );
    }, [currentSlide]);

    if (pricingError) {
        return (
            <div className='slide-container' data-slide>
                <div className='slide-page' style={{ justifyContent: 'center', alignItems: 'center', padding: '24px' }}>
                    <h1 className='text-xl font-bold headingColor text-center'>Unable to Load Pricing</h1>
                    <p className='bodyColor text-center mt-2'>Please refresh the page or contact us at orders@localthreadsohio.com</p>
                </div>
            </div>
        );
    }

    if (!pricingData) {
        return (
            <div className='slide-container' data-slide>
                <div className='slide-page' style={{ justifyContent: 'center', alignItems: 'center' }}>
                    <p className='bodyColor'>Loading pricing...</p>
                </div>
            </div>
        );
    }

    return (
        <div className={`slide-container ${hasError ? 'error-shake' : ''}`} data-slide>
            <div className='slide-page'>
                {currentSlide === 'intro' && (
                    <IntroSlide
                        selectedProject={selectedProject}
                        setSelectedProject={setSelectedProject}
                        onNext={handleNext}
                    />
                )}
                {currentSlide === 'garmentType' && (
                    <GarmentTypeSelect
                        selectedProject={selectedProject}
                        selectedGarmentType={selectedGarmentType}
                        setSelectedGarmentType={setSelectedGarmentType}
                        onNext={handleNext}
                        onPrevious={handlePrevious}
                    />
                )}
                {currentSlide === 'garmentModel' && (
                    <GarmentModelSelect
                        pricingData={pricingData}
                        selectedGarmentType={selectedGarmentType}
                        selectedModel={selectedModel}
                        setSelectedModel={setSelectedModel}
                        selectedGarment={selectedGarment}
                        setSelectedGarment={setSelectedGarment}
                        onNext={handleNext}
                        onPrevious={handlePrevious}
                    />
                )}
                {currentSlide === 'colorSelect' && (
                    <ColorSelect
                        selectedGarment={selectedGarment}
                        selectedColor={selectedColor}
                        setSelectedColor={setSelectedColor}
                        onNext={handleNext}
                        onPrevious={handlePrevious}
                    />
                )}
                {currentSlide === 'patchType' && (
                    <PatchTypeSelect
                        selectedPatchType={selectedPatchType}
                        setSelectedPatchType={setSelectedPatchType}
                        onNext={handleNext}
                        onPrevious={handlePrevious}
                    />
                )}
                {currentSlide === 'patchSize' && (
                    <PatchSizeSelect
                        selectedPatchType={selectedPatchType}
                        selectedPatchSize={selectedPatchSize}
                        setSelectedPatchSize={setSelectedPatchSize}
                        onNext={handleNext}
                        onPrevious={handlePrevious}
                    />
                )}
                {currentSlide === 'artworkSelect' && (
                    <ArtworkSelect
                        onNext={handleNext}
                        onPrevious={handlePrevious}
                        setUploadedImage={setSelectedArtwork}
                        setArtworkDescription={setArtworkDescription}
                    />
                )}
                {currentSlide === 'printLocations' && (
                    <PrintLocations
                        onNext={handleNext}
                        onPrevious={handlePrevious}
                        selectedGarmentType={selectedGarmentType}
                        selectedProject={selectedProject}
                        printLocations={printLocations}
                        setPrintLocations={setPrintLocations}
                    />
                )}
                {currentSlide === 'finalQuote' && (
                    <FinalQuote
                        onNext={handleNext}
                        onPrevious={handlePrevious}
                        pricingData={pricingData}
                        selectedProject={selectedProject}
                        selectedGarmentType={selectedGarmentType}
                        selectedModel={selectedModel}
                        selectedGarment={selectedGarment}
                        selectedColor={selectedColor}
                        selectedArtwork={selectedArtwork}
                        artworkDescription={artworkDescription}
                        selectedLocation={selectedLocation}
                        locationColorCounts={locationColorCounts}
                        locationThreadCounts={locationThreadCounts}
                        printLocations={printLocations}
                        selectedPatchType={selectedPatchType}
                        selectedPatchSize={selectedPatchSize}
                        setFinalQuote={setFinalQuote}
                    />
                )}
                {currentSlide === 'thankYou' && (
                    <ThankYou />
                )}
            </div>
            {/* In the flow, under the step, so a framed app grows to show it instead of covering the nav. */}
            {hasError && <p className="error-message" role="alert">Please make a selection to proceed.</p>}
        </div>
    );
}

export default App;
