import React, { useState, useCallback } from 'react'
import treecrown from './img/treecrown.png'
import ImagerySection from './components/ImagerySection'
import SummaryPanel from './components/SummaryPanel'
import ImageViewer from './components/ImageViewer'
import DetectionSettings from './components/DetectionSettings'
import VizLayerSelector from './components/VizLayerSelector'
import BiomassLegend from './components/BiomassLegend'
import { MapViewer } from './components/MapCapture'
import { useDetection } from './hooks/useDetection'
import { useMapCapture } from './hooks/useMapCapture'

export default function App() {
  const {
    imageFile,
    imageUrl,
    imageSize,
    detections,
    allDetections,
    status,
    error,
    settings,
    displayThresh,
    runMeta,
    loadImage,
    runDetection,
    updateSetting,
    setDisplayThresh,
    reset,
  } = useDetection()

  const hasImage    = !!imageUrl
  const hasResults  = status === 'success' || status === 'empty'
  const hasDetections = (detections?.length ?? 0) > 0
  const hasBiomass  = hasDetections && detections.some((d) => d.biomass_estimate_kg != null)

  const [vizLayer, setVizLayer] = useState('boxes')
  const [inputMode, setInputMode] = useState('upload')
  const [mapError, setMapError] = useState(null)

  const mapCapture = useMapCapture({
    onCapture: useCallback((file) => {
      setMapError(null)
      loadImage(file)
    }, [loadImage]),
    onError: setMapError,
  })

  // Reset to boxes view whenever a new run starts.
  React.useEffect(() => {
    if (status === 'loading') setVizLayer('boxes')
  }, [status])

  return (
    <div className="app-root">
      <div className="app-layout">
        <aside className="left-panel">
          <div className="left-panel__brand">
            <img src={treecrown} alt="TreeCrown" className="left-panel__logo" />
            <p className="left-panel__description">Individual crown detection from orthomosaic imagery</p>
          </div>
          <ImagerySection
            imageFile={imageFile}
            imageUrl={imageUrl}
            status={status}
            onFileSelect={loadImage}
            onRun={runDetection}
            onReset={() => { setMapError(null); reset() }}
            error={error}
            inputMode={inputMode}
            setInputMode={setInputMode}
            mapError={mapError}
            setMapError={setMapError}
            mapCapture={mapCapture}
          />

          <DetectionSettings
            settings={settings}
            displayThresh={displayThresh}
            imageSize={imageSize}
            hasResults={hasResults}
            onChangeSetting={updateSetting}
            onChangeDisplayThresh={setDisplayThresh}
          />

          {hasResults && (
            <SummaryPanel
              detections={detections}
              allDetections={allDetections}
              imageSize={imageSize}
              runMeta={runMeta}
            />
          )}

          <footer className="panel-footer">
            <p className="footer-label">Detection Model</p>
            <p className="footer-value">DeepForest v2 — weecology/deepforest-tree</p>
            <p className="footer-note">
              Detects individual tree crowns from RGB orthomosaic imagery using
              a RetinaNet backbone trained on NEON airborne observations.
              Best on nadir-view imagery at 10–40 cm / px GSD.
            </p>
          </footer>
        </aside>

        <main className="viewer-area">
          {hasImage ? (
            <>
              <ImageViewer
                imageUrl={imageUrl}
                detections={detections}
                imageSize={imageSize}
                status={status}
                hasImage={hasImage}
                vizLayer={vizLayer}
                useSegmentation={settings.useSegmentation}
              />
              <VizLayerSelector
                vizLayer={vizLayer}
                onChangeLayer={setVizLayer}
                hasDetections={hasDetections}
                hasBiomass={hasBiomass}
                segmentationUsed={runMeta?.segmentationUsed}
              />
              {vizLayer === 'biomass' && hasDetections && (
                <BiomassLegend
                  detections={detections}
                  hasBiomass={hasBiomass}
                />
              )}
            </>
          ) : inputMode === 'map' ? (
            <MapViewer
              bounds={mapCapture.bounds}
              isDrawing={mapCapture.isDrawing}
              onRectangleDrawn={mapCapture.handleRectangleDrawn}
              onDrawingChange={mapCapture.setDrawing}
              onMapReady={mapCapture.mapRef}
            />
          ) : (
            <ImageViewer
              imageUrl={imageUrl}
              detections={detections}
              imageSize={imageSize}
              status={status}
              hasImage={hasImage}
              vizLayer={vizLayer}
              useSegmentation={settings.useSegmentation}
            />
          )}
        </main>
      </div>
    </div>
  )
}
