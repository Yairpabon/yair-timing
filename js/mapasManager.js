/**
 * ============================================
 * MÓDULO: mapasManager.js
 * ============================================
 * 
 * Gestiona la lógica de mapas y parciales para cada evento
 * 
 * Funciones principales:
 * - loadEventoMapa(evento_id)
 * - saveParcial(evento_id, parcialData)
 * - getParciales(evento_id)
 * - deleteParcial(parcial_id)
 * - updateParcial(parcial_id, parcialData)
 * - linkParcialToCSV(parcial_id, columna_csv)
 * - generateMapPreview(ruta_geojson, parciales)
 * - reorderParciales(evento_id, parciales)
 * - exportMapConfig(evento_id)
 * - importMapConfig(evento_id, config)
 * - validateParcial(parcialData)
 * 
 * Dependencias: supabaseClient.js
 */

const YairMapas = (() => {
  'use strict';

  // ============================================
  // 1. CARGAR CONFIGURACIÓN COMPLETA DE MAPA
  // ============================================

  /**
   * Carga toda la configuración de mapa para un evento
   * @param {number} evento_id - ID del evento
   * @returns {Promise<Object>} {mapa_config, ruta_geojson, parciales[]}
   */
  async function loadEventoMapa(evento_id) {
    try {
      if (!evento_id) throw new Error('evento_id requerido');

      const { data: evento, error: eventoError } = await supabase
        .from('eventos')
        .select('id, mapa_config, ruta_geojson, puntos_auto_ignorados')
        .eq('id', evento_id)
        .single();

      if (eventoError) throw eventoError;
      if (!evento) throw new Error('Evento no encontrado');

      // Cargar parciales del evento
      const parciales = await getParciales(evento_id);

      return {
        evento_id: evento.id,
        mapa_config: evento.mapa_config || {
          zoom: 13,
          center: [0, 0],
          estilo: 'osm'
        },
        ruta_geojson: evento.ruta_geojson,
        puntos_auto_ignorados: evento.puntos_auto_ignorados || true,
        parciales: parciales
      };
    } catch (error) {
      console.error('Error loading evento mapa:', error);
      throw error;
    }
  }

  // ============================================
  // 2. GESTIÓN DE PARCIALES
  // ============================================

  /**
   * Obtiene todos los parciales de un evento, ordenados
   * @param {number} evento_id - ID del evento
   * @returns {Promise<Array>} Array de parciales ordenados
   */
  async function getParciales(evento_id) {
    try {
      if (!evento_id) throw new Error('evento_id requerido');

      const { data: parciales, error } = await supabase
        .from('parciales')
        .select('*')
        .eq('evento_id', evento_id)
        .order('orden', { ascending: true });

      if (error) throw error;
      return parciales || [];
    } catch (error) {
      console.error('Error fetching parciales:', error);
      throw error;
    }
  }

  /**
   * Crea un nuevo parcial para un evento
   * @param {number} evento_id - ID del evento
   * @param {Object} parcialData - {nombre, distancia_km, orden, latitud, longitud, columna_csv}
   * @returns {Promise<Object>} Parcial creado
   */
  async function saveParcial(evento_id, parcialData) {
    try {
      // Validar datos
      const validation = validateParcial(parcialData);
      if (!validation.valid) {
        throw new Error(`Validación fallida: ${validation.errors.join(', ')}`);
      }

      if (!evento_id) throw new Error('evento_id requerido');

      // Preparar datos
      const datosInsert = {
        evento_id,
        nombre: parcialData.nombre.trim(),
        distancia_km: parseFloat(parcialData.distancia_km),
        orden: parseInt(parcialData.orden),
        latitud: parcialData.latitud ? parseFloat(parcialData.latitud) : null,
        longitud: parcialData.longitud ? parseFloat(parcialData.longitud) : null,
        columna_csv: parcialData.columna_csv ? parcialData.columna_csv.trim() : null
      };

      // Si hay ID, es una actualización
      if (parcialData.id) {
        const { data, error } = await supabase
          .from('parciales')
          .update(datosInsert)
          .eq('id', parcialData.id)
          .select()
          .single();

        if (error) throw error;
        return data;
      }

      // Si no hay ID, es creación
      const { data, error } = await supabase
        .from('parciales')
        .insert(datosInsert)
        .select()
        .single();

      if (error) throw error;
      return data;
    } catch (error) {
      console.error('Error saving parcial:', error);
      throw error;
    }
  }

  /**
   * Actualiza un parcial existente
   * @param {number} parcial_id - ID del parcial
   * @param {Object} parcialData - Datos a actualizar
   * @returns {Promise<Object>} Parcial actualizado
   */
  async function updateParcial(parcial_id, parcialData) {
    try {
      if (!parcial_id) throw new Error('parcial_id requerido');

      const { data, error } = await supabase
        .from('parciales')
        .update(parcialData)
        .eq('id', parcial_id)
        .select()
        .single();

      if (error) throw error;
      return data;
    } catch (error) {
      console.error('Error updating parcial:', error);
      throw error;
    }
  }

  /**
   * Elimina un parcial
   * @param {number} parcial_id - ID del parcial a eliminar
   * @returns {Promise<void>}
   */
  async function deleteParcial(parcial_id) {
    try {
      if (!parcial_id) throw new Error('parcial_id requerido');

      const { error } = await supabase
        .from('parciales')
        .delete()
        .eq('id', parcial_id);

      if (error) throw error;
    } catch (error) {
      console.error('Error deleting parcial:', error);
      throw error;
    }
  }

  /**
   * Cambia el orden de los parciales
   * @param {number} evento_id - ID del evento
   * @param {Array} parcialeIds - Array de IDs en nuevo orden [id1, id2, id3...]
   * @returns {Promise<void>}
   */
  async function reorderParciales(evento_id, parcialesIds) {
    try {
      if (!evento_id || !parcialesIds || !Array.isArray(parcialesIds)) {
        throw new Error('evento_id y parcialesIds requeridos');
      }

      // Actualizar orden de cada parcial
      const updates = parcialesIds.map((id, index) => ({
        id,
        orden: index + 1
      }));

      // Ejecutar actualizaciones en paralelo
      const promises = updates.map(update =>
        supabase
          .from('parciales')
          .update({ orden: update.orden })
          .eq('id', update.id)
      );

      const results = await Promise.all(promises);

      // Verificar errores
      for (const result of results) {
        if (result.error) throw result.error;
      }
    } catch (error) {
      console.error('Error reordering parciales:', error);
      throw error;
    }
  }

  // ============================================
  // 3. VINCULACIÓN CON CSV
  // ============================================

  /**
   * Vincula un parcial con una columna del CSV
   * @param {number} parcial_id - ID del parcial
   * @param {string} columna_csv - Nombre de la columna CSV (ej: "Tiempo Control 1")
   * @returns {Promise<Object>} Parcial actualizado
   */
  async function linkParcialToCSV(parcial_id, columna_csv) {
    try {
      if (!parcial_id) throw new Error('parcial_id requerido');

      return await updateParcial(parcial_id, {
        columna_csv: columna_csv || null
      });
    } catch (error) {
      console.error('Error linking parcial to CSV:', error);
      throw error;
    }
  }

  /**
   * Obtiene el mapeo entre parciales y columnas CSV
   * @param {number} evento_id - ID del evento
   * @returns {Promise<Object>} {parcial_id: columna_csv, ...}
   */
  async function getParcialCSVMapping(evento_id) {
    try {
      const parciales = await getParciales(evento_id);
      const mapping = {};

      parciales.forEach(parcial => {
        if (parcial.columna_csv) {
          mapping[parcial.id] = parcial.columna_csv;
        }
      });

      return mapping;
    } catch (error) {
      console.error('Error getting parcial CSV mapping:', error);
      throw error;
    }
  }

  // ============================================
  // 4. CONFIGURACIÓN DE MAPA
  // ============================================

  /**
   * Guarda la configuración general del mapa
   * @param {number} evento_id - ID del evento
   * @param {Object} mapaConfig - {zoom, center: [lat, lng], estilo}
   * @returns {Promise<Object>} Evento actualizado
   */
  async function saveMapaConfig(evento_id, mapaConfig) {
    try {
      if (!evento_id) throw new Error('evento_id requerido');

      // Validar configuración
      if (!mapaConfig.zoom || !mapaConfig.center || !Array.isArray(mapaConfig.center)) {
        throw new Error('Configuración de mapa inválida: requiere zoom, center[lat,lng]');
      }

      const { data, error } = await supabase
        .from('eventos')
        .update({
          mapa_config: mapaConfig
        })
        .eq('id', evento_id)
        .select()
        .single();

      if (error) throw error;
      return data;
    } catch (error) {
      console.error('Error saving mapa config:', error);
      throw error;
    }
  }

  /**
   * Guarda la ruta del evento en formato GeoJSON
   * @param {number} evento_id - ID del evento
   * @param {Object} geojson - GeoJSON FeatureCollection
   * @returns {Promise<Object>} Evento actualizado
   */
  async function saveRutaGeojson(evento_id, geojson) {
    try {
      if (!evento_id) throw new Error('evento_id requerido');
      if (!geojson) throw new Error('GeoJSON requerido');

      const { data, error } = await supabase
        .from('eventos')
        .update({
          ruta_geojson: geojson
        })
        .eq('id', evento_id)
        .select()
        .single();

      if (error) throw error;
      return data;
    } catch (error) {
      console.error('Error saving ruta geojson:', error);
      throw error;
    }
  }

  /**
   * Configura si se ignoran puntos automáticos del mapa
   * @param {number} evento_id - ID del evento
   * @param {boolean} ignorar - true/false
   * @returns {Promise<Object>} Evento actualizado
   */
  async function setPuntosAutoIgnorados(evento_id, ignorar) {
    try {
      if (!evento_id) throw new Error('evento_id requerido');

      const { data, error } = await supabase
        .from('eventos')
        .update({
          puntos_auto_ignorados: !!ignorar
        })
        .eq('id', evento_id)
        .select()
        .single();

      if (error) throw error;
      return data;
    } catch (error) {
      console.error('Error setting puntos auto ignorados:', error);
      throw error;
    }
  }

  // ============================================
  // 5. EXPORTACIÓN E IMPORTACIÓN
  // ============================================

  /**
   * Exporta la configuración completa del mapa
   * @param {number} evento_id - ID del evento
   * @returns {Promise<Object>} Configuración completa del mapa
   */
  async function exportMapConfig(evento_id) {
    try {
      const mapaData = await loadEventoMapa(evento_id);

      return {
        version: '1.0.0',
        exported_at: new Date().toISOString(),
        evento_id: evento_id,
        mapa_config: mapaData.mapa_config,
        ruta_geojson: mapaData.ruta_geojson,
        puntos_auto_ignorados: mapaData.puntos_auto_ignorados,
        parciales: mapaData.parciales
      };
    } catch (error) {
      console.error('Error exporting map config:', error);
      throw error;
    }
  }

  /**
   * Importa una configuración de mapa
   * @param {number} evento_id - ID del evento destino
   * @param {Object} config - Configuración exportada
   * @returns {Promise<Object>} Resultado de importación
   */
  async function importMapConfig(evento_id, config) {
    try {
      if (!evento_id) throw new Error('evento_id requerido');
      if (!config) throw new Error('Configuración requerida');

      const result = {
        success: false,
        errors: [],
        parciales_importados: 0
      };

      // Importar configuración de mapa
      if (config.mapa_config) {
        await saveMapaConfig(evento_id, config.mapa_config);
      }

      // Importar ruta GeoJSON
      if (config.ruta_geojson) {
        await saveRutaGeojson(evento_id, config.ruta_geojson);
      }

      // Importar flag de puntos automáticos
      if (config.hasOwnProperty('puntos_auto_ignorados')) {
        await setPuntosAutoIgnorados(evento_id, config.puntos_auto_ignorados);
      }

      // Importar parciales
      if (config.parciales && Array.isArray(config.parciales)) {
        for (const parcial of config.parciales) {
          try {
            // Eliminar ID para crear nuevo parcial
            const { id, created_at, updated_at, ...parcialData } = parcial;
            await saveParcial(evento_id, parcialData);
            result.parciales_importados++;
          } catch (error) {
            result.errors.push(`Error importando parcial "${parcial.nombre}": ${error.message}`);
          }
        }
      }

      result.success = result.errors.length === 0;
      return result;
    } catch (error) {
      console.error('Error importing map config:', error);
      throw error;
    }
  }

  // ============================================
  // 6. GENERACIÓN DE PREVIEW
  // ============================================

  /**
   * Genera un objeto de preview del mapa (para mostrar en modal)
   * @param {Object} ruta_geojson - Ruta en formato GeoJSON
   * @param {Array} parciales - Array de parciales
   * @returns {Object} Objeto con datos para renderizar en Leaflet
   */
  function generateMapPreview(ruta_geojson, parciales) {
    try {
      const preview = {
        ruta: null,
        parciales: [],
        bounds: null,
        center: [0, 0]
      };

      // Procesar ruta GeoJSON
      if (ruta_geojson && ruta_geojson.features) {
        const coordinates = [];
        ruta_geojson.features.forEach(feature => {
          if (feature.geometry && feature.geometry.coordinates) {
            if (feature.geometry.type === 'LineString') {
              coordinates.push(...feature.geometry.coordinates);
            }
          }
        });

        if (coordinates.length > 0) {
          preview.ruta = coordinates;
          // Calcular bounds
          const lats = coordinates.map(c => c[1]);
          const lngs = coordinates.map(c => c[0]);
          preview.bounds = [
            [Math.min(...lats), Math.min(...lngs)],
            [Math.max(...lats), Math.max(...lngs)]
          ];
          // Calcular centro
          preview.center = [
            (Math.min(...lats) + Math.max(...lats)) / 2,
            (Math.min(...lngs) + Math.max(...lngs)) / 2
          ];
        }
      }

      // Procesar parciales
      if (parciales && Array.isArray(parciales)) {
        preview.parciales = parciales.map(p => ({
          id: p.id,
          nombre: p.nombre,
          distancia_km: p.distancia_km,
          orden: p.orden,
          lat: p.latitud,
          lng: p.longitud,
          columna_csv: p.columna_csv
        }));
      }

      return preview;
    } catch (error) {
      console.error('Error generating map preview:', error);
      throw error;
    }
  }

  // ============================================
  // 7. VALIDACIÓN
  // ============================================

  /**
   * Valida los datos de un parcial
   * @param {Object} parcialData - Datos a validar
   * @returns {Object} {valid: boolean, errors: []}
   */
  function validateParcial(parcialData) {
    const errors = [];

    if (!parcialData.nombre || parcialData.nombre.trim() === '') {
      errors.push('Nombre del parcial requerido');
    }

    if (parcialData.distancia_km === undefined || parcialData.distancia_km === null || isNaN(parseFloat(parcialData.distancia_km))) {
      errors.push('Distancia (km) requerida y debe ser un número');
    }

    if (parcialData.orden === undefined || parcialData.orden === null || isNaN(parseInt(parcialData.orden))) {
      errors.push('Orden requerido y debe ser un número');
    }

    if (parcialData.orden && parseInt(parcialData.orden) < 1) {
      errors.push('Orden debe ser mayor a 0');
    }

    // Validar coordenadas (opcional pero si una existe, debe existir la otra)
    if ((parcialData.latitud || parcialData.longitud) && !(parcialData.latitud && parcialData.longitud)) {
      errors.push('Si defines latitud, también debes definir longitud (y viceversa)');
    }

    if (parcialData.latitud && (isNaN(parseFloat(parcialData.latitud)) || parseFloat(parcialData.latitud) < -90 || parseFloat(parcialData.latitud) > 90)) {
      errors.push('Latitud inválida (debe estar entre -90 y 90)');
    }

    if (parcialData.longitud && (isNaN(parseFloat(parcialData.longitud)) || parseFloat(parcialData.longitud) < -180 || parseFloat(parcialData.longitud) > 180)) {
      errors.push('Longitud inválida (debe estar entre -180 y 180)');
    }

    return {
      valid: errors.length === 0,
      errors
    };
  }

  // ============================================
  // 8. BÚSQUEDA Y FILTRADO
  // ============================================

  /**
   * Busca parciales por nombre
   * @param {Array} parciales - Array de parciales
   * @param {string} query - Término de búsqueda
   * @returns {Array} Parciales que coinciden
   */
  function searchParciales(parciales, query) {
    if (!query || query.trim() === '') return parciales;

    const lowerQuery = query.toLowerCase().trim();
    return parciales.filter(p =>
      p.nombre.toLowerCase().includes(lowerQuery)
    );
  }

  /**
   * Obtiene parcial por ID
   * @param {Array} parciales - Array de parciales
   * @param {number} parcial_id - ID a buscar
   * @returns {Object|null} Parcial encontrado o null
   */
  function findParcialById(parciales, parcial_id) {
    return parciales.find(p => p.id === parcial_id) || null;
  }

  // ============================================
  // API PÚBLICA
  // ============================================

  return {
    // Cargar
    loadEventoMapa,
    getParciales,
    getParcialCSVMapping,

    // Crear/Actualizar/Eliminar parciales
    saveParcial,
    updateParcial,
    deleteParcial,
    reorderParciales,

    // Vinculación CSV
    linkParcialToCSV,

    // Configuración
    saveMapaConfig,
    saveRutaGeojson,
    setPuntosAutoIgnorados,

    // Exportación/Importación
    exportMapConfig,
    importMapConfig,

    // Preview
    generateMapPreview,

    // Validación
    validateParcial,

    // Búsqueda
    searchParciales,
    findParcialById
  };
})();

// Exportar para uso global
if (typeof module !== 'undefined' && module.exports) {
  module.exports = YairMapas;
}
