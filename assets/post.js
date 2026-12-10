jQuery(function($){

  function safeText(v){ return String(v == null ? '' : v); }
  function cffReplaceAll(str, find, rep){
    return String(str || '').split(find).join(rep);
  }
  function escapeReg(s){
    return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
  function generateRowId(){
    return 'row_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
  }

  function buildEditorIdFromName(name){
    var base = String(name || '')
      .replace(/[^A-Za-z0-9_]+/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_+|_+$/g, '');
    return (base ? 'cff_wys_' + base : '');
  }

  function syncWysiwygIds($scope){
    ($scope && $scope.length ? $scope : $(document)).find('textarea.cff-wysiwyg[name]').each(function(){
      var nextId = buildEditorIdFromName($(this).attr('name'));
      if (!nextId) return;

      var oldId = this.id || '';
      this.id = nextId;

      var $cfg = $(this).siblings('.cff-wysiwyg-settings').first();
      if (!$cfg.length && oldId) {
        $cfg = $(this)
          .closest('.cff-field, .cff-subfield-input, .cff-rep-row, .cff-flex-row')
          .find('.cff-wysiwyg-settings[data-editor-id="' + oldId + '"]')
          .first();
      }
      if ($cfg.length) {
        $cfg.attr('data-editor-id', nextId);
      }
    });
  }

  var cffPostConfirm = (function(){
    var $overlay, $title, $message, $confirm, $cancel;
    var pendingAction = null;

    function ensure(){
      if ($overlay && $overlay.length) return;

      $overlay = $(
        '<div class="cff-confirm-overlay" hidden>' +
          '<div class="cff-confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="cff-post-confirm-title">' +
            '<h2 id="cff-post-confirm-title" class="cff-confirm-title"></h2>' +
            '<p class="cff-confirm-message"></p>' +
            '<div class="cff-confirm-actions">' +
              '<button type="button" class="button button-secondary cff-confirm-cancel">Cancel</button>' +
              '<button type="button" class="button button-primary cff-confirm-accept">Delete</button>' +
            '</div>' +
          '</div>' +
        '</div>'
      );

      $('body').append($overlay);
      $title = $overlay.find('.cff-confirm-title');
      $message = $overlay.find('.cff-confirm-message');
      $confirm = $overlay.find('.cff-confirm-accept');
      $cancel = $overlay.find('.cff-confirm-cancel');

      $overlay.on('click', function(e){
        if (e.target === $overlay[0]) {
          close();
        }
      });

      $cancel.on('click', close);

      $confirm.on('click', function(){
        var action = pendingAction;
        close();
        if (typeof action === 'function') {
          action();
        }
      });

      $(document).on('keydown.cffPostConfirm', function(e){
        if (!$overlay || $overlay.attr('hidden')) return;
        if (e.key === 'Escape') {
          close();
        }
      });
    }

    function open(options){
      ensure();
      options = options || {};
      pendingAction = typeof options.onConfirm === 'function' ? options.onConfirm : null;
      $title.text(options.title || 'Confirm action');
      $message.text(options.message || 'Are you sure you want to continue?');
      $cancel.text(options.cancelText || 'Cancel');
      $confirm.text(options.confirmText || 'Delete');
      $overlay.removeAttr('hidden');
      $confirm.trigger('focus');
    }

    function close(){
      pendingAction = null;
      if ($overlay) {
        $overlay.attr('hidden', 'hidden');
      }
    }

    return {
      open: open
    };
  })();

  function confirmRemoveRow(options){
    cffPostConfirm.open(options || {});
  }

  function getRepeaterRowsWrap($rep){
    if (!$rep || !$rep.length) return $();
    var $rows = $rep.children('.cff-rep-rows').first();
    if ($rows.length) return $rows;
    return $rep.find('> .cff-rep-table > .cff-rep-rows').first();
  }

  /* -------------------------
   * WYSIWYG init/remove (single source of truth)
   * ------------------------- */
  window.cffInitWysiwyg = function($scope){
    if (!window.wp || !wp.editor || !wp.editor.initialize) return;
    syncWysiwygIds($scope);

    var defaults = (wp.editor.getDefaultSettings)
      ? wp.editor.getDefaultSettings()
      : { tinymce: {}, quicktags: true, mediaButtons: true };

    $scope.find('textarea.cff-wysiwyg[id]').each(function(){
      var id = this.id;
      if (!id) return;
      if (window.tinymce && tinymce.get(id)) return;

      var settings = $.extend(true, {}, defaults, {
        tinymce: true,
        quicktags: true,
        mediaButtons: true
      });

      var $cfg = $(this).closest('.cff-field, .cff-subfield-input, .cff-rep-row, .cff-flex-row')
        .find('.cff-wysiwyg-settings[data-editor-id="'+id+'"]');

      if ($cfg.length) {
        try { settings = $.extend(true, settings, JSON.parse($cfg.val() || '{}')); } catch(e){}
      }

      wp.editor.initialize(id, settings);
    });
  };

  window.cffRemoveWysiwyg = function($scope){
    if (!window.wp || !wp.editor || !wp.editor.remove) return;
    $scope.find('textarea.cff-wysiwyg[id]').each(function(){
      try { wp.editor.remove(this.id); } catch(e){}
    });
  };

  /* -------------------------
   * Media picker (tetap, aman)
   * ------------------------- */
  function renderMedia($wrap, id){
    var $id = $wrap.children('.cff-media-id').first();
    var $url = $wrap.children('.cff-media-url').first();
    var $preview = $wrap.children('.cff-media-preview').first();
    var $actions = $preview.find('.cff-media-actions').detach();

    $id.val(id || '');
    if ($url.length) $url.val('');

    if (!id){
      $preview.empty().append($('<span/>', { class: 'cff-muted', text: 'No file selected' }));
      if ($actions.length) {
        $preview.append($actions);
      }
      return;
    }

    $preview.empty().append(
      $('<span/>').append(
        document.createTextNode('Attachment ID: '),
        $('<strong/>', { text: String(id) })
      )
    );
    if ($actions.length) {
      $preview.append($actions);
    }
  }

  function getMediaMaxUploadMb($wrap){
    var value = parseInt($wrap.attr('data-max-upload-mb') || '2', 10) || 0;
    return value > 0 ? value : 2;
  }

  function clearMediaNotice($wrap){
    $wrap.find('.cff-media-notice').remove();
    $wrap.removeClass('is-error');
  }

  function setMediaNotice($wrap, message){
    var text = String(message || '').trim();
    clearMediaNotice($wrap);
    if (!text) return;
    $('<div/>', {
      'class': 'cff-media-notice',
      text: text
    }).appendTo($wrap);
    $wrap.addClass('is-error');
  }

  function getAttachmentFilesizeBytes(att){
    if (!att) return 0;
    if (typeof att.filesizeInBytes === 'number' && att.filesizeInBytes > 0) return att.filesizeInBytes;
    if (typeof att.filesizeRaw === 'number' && att.filesizeRaw > 0) return att.filesizeRaw;
    if (att.filesize && typeof att.filesize === 'object') {
      if (typeof att.filesize.bytes === 'number' && att.filesize.bytes > 0) return att.filesize.bytes;
      if (typeof att.filesize.raw === 'number' && att.filesize.raw > 0) return att.filesize.raw;
    }
    if (typeof att.filesize === 'number' && att.filesize > 0) return att.filesize;
    return 0;
  }

  function formatMegabytes(bytes){
    return (bytes / (1024 * 1024)).toFixed(2).replace(/\.00$/, '');
  }

  function updateMediaFrameUploadText(frame, maxUploadMb){
    if (!frame || !frame.$el) return;
    var text = 'Maximum upload file size: ' + maxUploadMb + ' MB.';
    frame.$el.find('.max-upload-size').text(text);
  }

  function getGlobalUploaderMultipartParams(){
    if (!window.wp || !wp.Uploader || !wp.Uploader.defaults) return null;
    if (!wp.Uploader.defaults.multipart_params) {
      wp.Uploader.defaults.multipart_params = {};
    }
    return wp.Uploader.defaults.multipart_params;
  }

  function getGlobalUploaderFilters(){
    if (!window.wp || !wp.Uploader || !wp.Uploader.defaults) return null;
    if (!wp.Uploader.defaults.filters) {
      wp.Uploader.defaults.filters = {};
    }
    return wp.Uploader.defaults.filters;
  }

  function getMediaViewSettings(){
    if (!window.wp || !wp.media || !wp.media.view || !wp.media.view.settings) return null;
    return wp.media.view.settings;
  }

  function getMediaLibraryTypes($wrap, type){
    if (type === 'image') {
      return ['image', 'video'];
    }

    var raw = String($wrap.attr('data-library-types') || '').trim();
    if (!raw) return [];

    try {
      var parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.filter(function(item){
          return typeof item === 'string' && $.trim(item) !== '';
        });
      }
    } catch (e) {}

    return [];
  }

  function overrideMediaUtilsValidateFileSize(maxUploadMb){
    if (!window.wp || !wp.mediaUtils || typeof wp.mediaUtils.validateFileSize !== 'function') {
      return null;
    }

    var original = wp.mediaUtils.validateFileSize;
    var overrideBytes = parseInt(maxUploadMb, 10) > 0 ? (parseInt(maxUploadMb, 10) * 1024 * 1024) : 0;

    wp.mediaUtils.validateFileSize = function(file, maxUploadFileSize){
      var effectiveMax = maxUploadFileSize;
      if (overrideBytes > 0 && (!effectiveMax || effectiveMax < overrideBytes)) {
        effectiveMax = overrideBytes;
      }
      try {
        return original.call(this, file, effectiveMax);
      } catch (error) {
        if (error && error.code === 'SIZE_ABOVE_LIMIT') {
          error.message = replaceMaxUploadMessage(error.message, parseInt(maxUploadMb, 10) || 0);
        }
        throw error;
      }
    };

    return original;
  }

  function restoreMediaUtilsValidateFileSize(original){
    if (!original || !window.wp || !wp.mediaUtils) return;
    wp.mediaUtils.validateFileSize = original;
  }

  function replaceMaxUploadMessage(message, maxUploadMb){
    var text = String(message || '');
    var limit = parseInt(maxUploadMb, 10) || 0;
    if (!limit) return text;

    var suffix = ' Maximum allowed size: ' + limit + ' MB.';
    if (text.indexOf('This file exceeds the maximum upload size for this site.') !== -1) {
      return text.replace('This file exceeds the maximum upload size for this site.', 'This file exceeds the maximum upload size for this site.' + suffix);
    }
    return text + suffix;
  }

  function overridePluploadSizeLimitMessage(maxUploadMb){
    if (typeof window.pluploadL10n !== 'object' || !window.pluploadL10n) {
      return null;
    }

    var original = window.pluploadL10n.file_exceeds_size_limit;
    var limit = parseInt(maxUploadMb, 10) || 0;
    if (!limit) {
      return original;
    }

    window.pluploadL10n.file_exceeds_size_limit = '%s exceeds the maximum upload size for this site. Maximum allowed size: ' + limit + ' MB.';
    return original;
  }

  function restorePluploadSizeLimitMessage(original){
    if (typeof window.pluploadL10n !== 'object' || !window.pluploadL10n || original == null) {
      return;
    }
    window.pluploadL10n.file_exceeds_size_limit = original;
  }

  function setMediaFrameUploadLimit(frame, maxUploadMb){
    var value = String(maxUploadMb || '');
    var maxFileSize = value ? (value + 'mb') : '';
    var maxFileBytes = parseInt(value, 10) > 0 ? (parseInt(value, 10) * 1024 * 1024) : 0;
    var globalParams = getGlobalUploaderMultipartParams();
    var globalFilters = getGlobalUploaderFilters();
    var mediaViewSettings = getMediaViewSettings();
    if (globalParams) {
      globalParams.tk_upload_limit_mb = value;
    }
    if (globalFilters) {
      globalFilters.max_file_size = maxFileSize;
    }
    if (mediaViewSettings && maxFileBytes > 0) {
      mediaViewSettings.maxUploadFileSize = maxFileBytes;
    }

    if (!frame || !frame.uploader || !frame.uploader.uploader) return;

    var uploader = frame.uploader.uploader;
    if (typeof uploader.setOption === 'function') {
      var current = (typeof uploader.getOption === 'function')
        ? (uploader.getOption('multipart_params') || {})
        : {};
      uploader.setOption('multipart_params', $.extend({}, current, {
        tk_upload_limit_mb: value
      }));

      var currentFilters = (typeof uploader.getOption === 'function')
        ? (uploader.getOption('filters') || {})
        : {};
      uploader.setOption('filters', $.extend({}, currentFilters, {
        max_file_size: maxFileSize
      }));
      return;
    }

    if (uploader.settings) {
      uploader.settings.multipart_params = $.extend({}, uploader.settings.multipart_params || {}, {
        tk_upload_limit_mb: value
      });
      uploader.settings.filters = $.extend({}, uploader.settings.filters || {}, {
        max_file_size: maxFileSize
      });
    }
  }

  function restoreMediaFrameUploadLimit(frame, previousValue){
    var globalParams = getGlobalUploaderMultipartParams();
    var globalFilters = getGlobalUploaderFilters();
    var mediaViewSettings = getMediaViewSettings();
    if (globalParams) {
      if (previousValue === undefined || previousValue === null || previousValue === '') {
        delete globalParams.tk_upload_limit_mb;
      } else {
        globalParams.tk_upload_limit_mb = previousValue;
      }
    }
    if (globalFilters) {
      if (previousValue === undefined || previousValue === null || previousValue === '') {
        delete globalFilters.max_file_size;
      } else {
        globalFilters.max_file_size = String(previousValue) + 'mb';
      }
    }
    if (mediaViewSettings) {
      if (previousValue === undefined || previousValue === null || previousValue === '') {
        delete mediaViewSettings.maxUploadFileSize;
      } else {
        mediaViewSettings.maxUploadFileSize = parseInt(previousValue, 10) * 1024 * 1024;
      }
    }

    if (!frame || !frame.uploader || !frame.uploader.uploader) return;

    var uploader = frame.uploader.uploader;
    var current = {};

    if (typeof uploader.getOption === 'function') {
      current = uploader.getOption('multipart_params') || {};
    } else if (uploader.settings && uploader.settings.multipart_params) {
      current = uploader.settings.multipart_params;
    }

    current = $.extend({}, current);
    if (previousValue === undefined || previousValue === null || previousValue === '') {
      delete current.tk_upload_limit_mb;
    } else {
      current.tk_upload_limit_mb = previousValue;
    }

    var currentFilters = {};
    if (typeof uploader.getOption === 'function') {
      currentFilters = uploader.getOption('filters') || {};
    } else if (uploader.settings && uploader.settings.filters) {
      currentFilters = uploader.settings.filters;
    }

    currentFilters = $.extend({}, currentFilters);
    if (previousValue !== undefined && previousValue !== null && previousValue !== '') {
      currentFilters.max_file_size = String(previousValue) + 'mb';
    } else {
      delete currentFilters.max_file_size;
    }

    if (typeof uploader.setOption === 'function') {
      uploader.setOption('multipart_params', current);
      uploader.setOption('filters', currentFilters);
      return;
    }

    if (uploader.settings) {
      uploader.settings.multipart_params = current;
      uploader.settings.filters = currentFilters;
    }
  }

  function galleryItemPreviewHtml(att){
    var id = att && att.id ? att.id : '';
    var imgUrl =
      (att && att.sizes && att.sizes.medium && att.sizes.medium.url) ? att.sizes.medium.url :
      (att && att.sizes && att.sizes.thumbnail && att.sizes.thumbnail.url) ? att.sizes.thumbnail.url :
      (att && att.url) ? att.url : '';

    var $item = $('<div/>', { 'class': 'cff-gallery-item', 'data-id': String(id || '') });
    $('<button/>', {
      type: 'button',
      'class': 'button-link cff-gallery-remove',
      'aria-label': 'Remove image',
      title: 'Remove image'
    }).append($('<span/>', { 'class': 'dashicons dashicons-no-alt', 'aria-hidden': 'true' })).appendTo($item);

    var $preview = $('<div/>', { 'class': 'cff-gallery-item-preview' }).appendTo($item);
    if (imgUrl) {
      $('<img/>', { src: imgUrl, alt: '' }).appendTo($preview);
    } else {
      $('<span/>', { 'class': 'cff-muted', text: id ? ('Attachment ID: ' + id) : 'No image selected' }).appendTo($preview);
    }
    return $item;
  }

  function initGallerySortable($wrap){
    var $items = $wrap.find('.cff-gallery-items').first();
    if (!$.fn.sortable || !$items.length) return;
    if ($items.data('ui-sortable')) {
      try { $items.sortable('destroy'); } catch(e){}
    }
    $items.sortable({
      items: '> .cff-gallery-item',
      update: function(){
        $wrap.closest('form').trigger('change');
      }
    });
  }

  function renderGalleryItems($wrap, attachments){
    var $items = $wrap.find('.cff-gallery-items').first();
    var name = $wrap.data('name') || '';
    if (!$items.length || !name) return;

    $items.empty();
    (attachments || []).forEach(function(att){
      if (!att || !att.id) return;
      var $item = galleryItemPreviewHtml(att);
      $('<input/>', {
        type: 'hidden',
        name: name + '[]',
        value: att.id
      }).prependTo($item);
      $items.append($item);
    });

    initGallerySortable($wrap);
    $wrap.closest('form').trigger('change');
  }

  function collectGalleryAttachments($wrap){
    var items = [];
    $wrap.find('.cff-gallery-item').each(function(){
      var $item = $(this);
      var id = parseInt($item.attr('data-id') || '0', 10);
      if (!id) return;
      var imgUrl = $item.find('img').attr('src') || '';
      items.push({ id: id, url: imgUrl });
    });
    return items;
  }

  $(document).on('change', '.cff-copy-field-target', function(){
    var $btn = $(this).siblings('.cff-copy-field-action');
    var payload = $btn.attr('data-payload') || '';
    var lang = safeText($(this).val());
    $btn.val(lang ? payload + '|' + lang : payload);
  });

  $(document).on('click', '.cff-media-select', function(e){
    e.preventDefault();

    var $wrap = $(this).closest('.cff-media');
    if (!$wrap.length) return;

    var type = $wrap.data('type') || 'file';
    if (!window.wp || !wp.media) return;

    var maxUploadMb = getMediaMaxUploadMb($wrap);
    var libraryTypes = getMediaLibraryTypes($wrap, type);
    var globalParams = getGlobalUploaderMultipartParams();
    var previousUploadLimit = globalParams && Object.prototype.hasOwnProperty.call(globalParams, 'tk_upload_limit_mb')
      ? globalParams.tk_upload_limit_mb
      : '';
    var globalFilters = getGlobalUploaderFilters();
    var previousGlobalMaxFileSize = globalFilters && Object.prototype.hasOwnProperty.call(globalFilters, 'max_file_size')
      ? globalFilters.max_file_size
      : '';
    var mediaViewSettings = getMediaViewSettings();
    var previousMediaViewMaxUploadSize = mediaViewSettings && Object.prototype.hasOwnProperty.call(mediaViewSettings, 'maxUploadFileSize')
      ? mediaViewSettings.maxUploadFileSize
      : '';
    var originalValidateFileSize = overrideMediaUtilsValidateFileSize(maxUploadMb);
    var originalPluploadSizeLimitMessage = overridePluploadSizeLimitMessage(maxUploadMb);

    // Set uploader defaults before creating the media frame, because the frame
    // can snapshot plupload settings during construction.
    setMediaFrameUploadLimit(null, maxUploadMb);

    var frameOptions = {
      title: (type === 'image') ? 'Select media' : 'Select file',
      button: { text: 'Use this' },
      multiple: false,
      library: libraryTypes.length ? { type: libraryTypes } : {}
    };
    var frame;
    try {
      frame = wp.media(frameOptions);
    } catch (err) {
      if (window.console && typeof window.console.warn === 'function') {
        window.console.warn('CFF media frame failed with library filter; retrying without filter.', err);
      }
      frameOptions.library = {};
      frame = wp.media(frameOptions);
    }

    frame.on('open', function(){
      setMediaFrameUploadLimit(frame, maxUploadMb);
      updateMediaFrameUploadText(frame, maxUploadMb);
    });

    frame.on('content:render:browse', function(){
      setMediaFrameUploadLimit(frame, maxUploadMb);
      updateMediaFrameUploadText(frame, maxUploadMb);
    });

    frame.on('content:activate', function(){
      setMediaFrameUploadLimit(frame, maxUploadMb);
      updateMediaFrameUploadText(frame, maxUploadMb);
    });

    frame.on('close', function(){
      restoreMediaFrameUploadLimit(frame, previousUploadLimit);
      if (globalFilters) {
        if (previousGlobalMaxFileSize === undefined || previousGlobalMaxFileSize === null || previousGlobalMaxFileSize === '') {
          delete globalFilters.max_file_size;
        } else {
          globalFilters.max_file_size = previousGlobalMaxFileSize;
        }
      }
      if (mediaViewSettings) {
        if (previousMediaViewMaxUploadSize === undefined || previousMediaViewMaxUploadSize === null || previousMediaViewMaxUploadSize === '') {
          delete mediaViewSettings.maxUploadFileSize;
        } else {
          mediaViewSettings.maxUploadFileSize = previousMediaViewMaxUploadSize;
        }
      }
      restoreMediaUtilsValidateFileSize(originalValidateFileSize);
      restorePluploadSizeLimitMessage(originalPluploadSizeLimitMessage);
    });

    frame.on('select', function(){
      var sel = frame.state().get('selection');
      var model = sel && sel.first && sel.first();
      if (!model) return;

      var att = model.toJSON();
      if (!att || !att.id) return;

      var fileSizeBytes = getAttachmentFilesizeBytes(att);
      if (fileSizeBytes > (maxUploadMb * 1024 * 1024)) {
        setMediaNotice($wrap, 'Maximum upload size for this field is ' + maxUploadMb + ' MB. Selected file size is ' + formatMegabytes(fileSizeBytes) + ' MB.');
        return;
      }

      clearMediaNotice($wrap);
      $wrap.children('input.cff-media-id').first().val(att.id).trigger('change');
      $wrap.children('input.cff-media-url').first().val(att.url || '');

      var $preview = $wrap.children('.cff-media-preview').first();
      var $actions = $preview.find('.cff-media-actions').detach();
      $preview.empty();

      if (att.type === 'video' || (att.mime && String(att.mime).indexOf('video/') === 0)) {
        if (att.url) {
          var $video = $('<video>', { class: 'cff-media-video', controls: true, preload: 'metadata' });
          // Chrome skips <source type="video/quicktime">; without type it still plays H.264 .mov.
          var $source = $('<source>', { src: att.url });
          if (att.mime && att.mime !== 'video/quicktime') $source.attr('type', att.mime);
          $source.appendTo($video);
          $video.appendTo($preview);
          if ($actions.length) {
            $preview.append($actions);
          }
          return;
        }
      }

      if (type === 'image' && (att.type === 'image' || (att.mime && String(att.mime).indexOf('image/') === 0))) {
        var imgUrl =
          (att.sizes && att.sizes.medium && att.sizes.medium.url) ? att.sizes.medium.url :
          (att.sizes && att.sizes.thumbnail && att.sizes.thumbnail.url) ? att.sizes.thumbnail.url :
          att.url;

        if (imgUrl) {
          $('<img>', { src: imgUrl, class: 'cff-media-thumb', css:{ maxWidth:'150px', height:'auto', display:'block' } })
            .appendTo($preview);
          if ($actions.length) {
            $preview.append($actions);
          }
          return;
        }
      }

      if (att.url) {
        $('<a>', { href: att.url, target:'_blank', rel:'noopener noreferrer', text:(att.filename || att.url) })
          .appendTo($preview);
      } else {
        $preview.append($('<span/>', { class:'cff-muted', text:'Selected (ID: ' + att.id + ')' }));
      }
      if ($actions.length) {
        $preview.append($actions);
      }
    });

    frame.open();
  });

  $(document).on('click', '.cff-media-clear', function(e){
    e.preventDefault();
    var $wrap = $(this).closest('.cff-media');
    clearMediaNotice($wrap);
    renderMedia($wrap, '');
  });

  $(document).on('click', '.cff-gallery-select', function(e){
    e.preventDefault();

    var $wrap = $(this).closest('.cff-gallery');
    if (!$wrap.length || !window.wp || !wp.media) return;

    var existingIds = collectGalleryAttachments($wrap).map(function(item){ return item.id; });
    var frame = wp.media({
      title: 'Select gallery images',
      button: { text: 'Use images' },
      multiple: true,
      library: { type: ['image'] }
    });

    frame.on('open', function(){
      var selection = frame.state().get('selection');
      existingIds.forEach(function(id){
        var attachment = wp.media.attachment(id);
        if (attachment) {
          attachment.fetch();
          selection.add(attachment);
        }
      });
    });

    frame.on('select', function(){
      var attachments = [];
      frame.state().get('selection').each(function(model){
        var att = model.toJSON();
        if (att && att.id) attachments.push(att);
      });
      renderGalleryItems($wrap, attachments);
    });

    frame.open();
  });

  $(document).on('click', '.cff-gallery-clear', function(e){
    e.preventDefault();
    renderGalleryItems($(this).closest('.cff-gallery'), []);
  });

  $(document).on('click', '.cff-gallery-remove', function(e){
    e.preventDefault();
    var $wrap = $(this).closest('.cff-gallery');
    $(this).closest('.cff-gallery-item').remove();
    if ($wrap.length) {
      $wrap.closest('form').trigger('change');
    }
  });

  /* -------------------------
   * Color picker + hexa sync
   * ------------------------- */
  function normalizeHex(v){
    v = String(v || '').trim();
    if (!v) return '';
    if (v[0] !== '#') v = '#' + v;
    if (/^#[0-9a-fA-F]{3}$/.test(v)) {
      v = '#' + v[1] + v[1] + v[2] + v[2] + v[3] + v[3];
    }
    return v;
  }

  $(document).on('input change', '.cff-color-picker', function(){
    var $wrap = $(this).closest('.cff-color');
    var $text = $wrap.find('.cff-color-value');
    if ($text.length) $text.val(this.value).trigger('change');
  });

  $(document).on('input change', '.cff-color-value', function(){
    var $wrap = $(this).closest('.cff-color');
    var $picker = $wrap.find('.cff-color-picker');
    var v = normalizeHex($(this).val());
    if ($picker.length && /^#[0-9a-fA-F]{6}$/.test(v)) {
      $picker.val(v);
    }
  });

  /* -------------------------
   * Link picker (internal/custom)
   * ------------------------- */
  function initLinkPickers($scope){
     $scope = $scope && $scope.length ? $scope : $(document);

     $scope.find('.cff-link-picker').each(function(){
       var $wrap = $(this);

       var $modeInputs = $wrap.find('input[type=radio][name$="[mode]"]');
       var $internal   = $wrap.find('.cff-link-internal');
       var $custom     = $wrap.find('.cff-link-custom');
       var $select     = $wrap.find('.cff-link-select');
       var $postTypeFilter = $wrap.find('.cff-link-post-type-select');
       var $internalId = $wrap.find('.cff-link-internal-id');
       var $url        = $wrap.find('input[name$="[url]"]');
       var $parameter  = $wrap.find('.cff-link-parameter');
       var $hash       = $wrap.find('.cff-link-hash');

       // 🔒 TITLE INPUTS — berdiri sendiri
       var $internalTitle = $wrap.find('.cff-title-internal');
       var $customTitle   = $wrap.find('.cff-title-custom');

       function applyMode(mode){
         var isInternal = (mode === 'internal');

         $wrap.toggleClass('is-mode-internal', isInternal);
         $wrap.toggleClass('is-mode-custom', !isInternal);

         $internal.toggle(isInternal);
         $custom.toggle(!isInternal);

         // disable title yang tidak aktif
         if ($internalTitle.length) $internalTitle.prop('disabled', !isInternal);
         if ($customTitle.length)   $customTitle.prop('disabled', isInternal);
         if ($parameter.length) $parameter.prop('disabled', !isInternal);
         if ($hash.length) $hash.prop('disabled', !isInternal);

         if (isInternal) {
           updateInternalUrl();
         }

         // custom mode: kosongkan internal_id & select
         if (!isInternal) {
           $internalId.val('');
           if ($select.data('select2')) {
             $select.val(null).trigger('change');
           }
         }
       }

       function getPostTypeFilter(){
         return ($postTypeFilter.val() || $select.data('post-type') || 'any');
       }

       function cleanParameter(value){
         return String(value || '').trim().replace(/^[?&\s]+/, '');
       }

       function cleanHash(value){
         return String(value || '').trim().replace(/^[#\s]+/, '');
       }

       function buildInternalUrl(baseUrl){
         var url = String(baseUrl || '');
         var parameter = cleanParameter($parameter.val());
         var hash = cleanHash($hash.val());

         if (hash) {
           url = url.replace(/#.*$/, '');
         }

         if (parameter) {
           url += (url.indexOf('?') === -1 ? '?' : '&') + parameter;
         }

         if (hash) {
           url += '#' + hash;
         }

         return url;
       }

       function updateInternalUrl(){
         var baseUrl = String($select.data('base-url') || $select.attr('data-base-url') || '');
         if (!baseUrl) return;
         $url.val(buildInternalUrl(baseUrl));
       }

       function clearInternalSelection(){
         $internalId.val('');
         if ($internalTitle.length) $internalTitle.val('');
         $select.attr('data-base-url', '').data('base-url', '');
         if ($select.data('select2')) {
           $select.val(null).trigger('change');
         } else {
           $select.val('');
         }
       }

       // init mode
       var mode = $modeInputs.filter(':checked').val() || $wrap.data('mode') || 'custom';
       $modeInputs.filter('[value="' + mode + '"]').prop('checked', true);
       applyMode(mode);

       if ($select.length) {
         $select.attr('data-post-type', getPostTypeFilter()).data('post-type', getPostTypeFilter());
       }

       // init select2 (TANPA title logic)
       if ($select.length && $.fn.select2 && !$select.data('select2')) {
         $select.select2({
           width: '100%',
           placeholder: $select.data('placeholder') || 'Search…',
           allowClear: true,
           ajax: {
             delay: 250,
             transport: function(params, success, failure){
               var term = params.data && params.data.term ? params.data.term : '';
               var postType = getPostTypeFilter();

               $.post(CFFP.ajax, {
                 action: 'cff_search_posts',
                 nonce: CFFP.nonce,
                 q: term,
                 post_type: postType
               }, function(res){
                 success(res && res.success ? { results: res.data } : { results: [] });
               }, 'json').fail(failure);
             },
             processResults: function(data){ return data; }
           },
           templateResult: function(item){ return item.text || ''; },
           templateSelection: function(item){ return item.text || ''; },
           escapeMarkup: function(m){ return m; }
         });
       }

       // select2 events — TANPA TITLE
       $select.off('.cffLink');
       $select.on('select2:select.cffLink', function(e){
         var data = e.params && e.params.data ? e.params.data : {};
         $internalId.val(data.id || '');
         if (data.url) {
           $select.attr('data-base-url', data.url).data('base-url', data.url);
           $url.val(buildInternalUrl(data.url));
         }

         // auto pindah ke internal mode
         $modeInputs.filter('[value="internal"]').prop('checked', true);
         applyMode('internal');
       });

       $select.on('select2:clear.cffLink', function(){
         $internalId.val('');
         $select.attr('data-base-url', '').data('base-url', '');
       });

       $postTypeFilter.off('.cffLink');
       $postTypeFilter.on('change.cffLink', function(){
         var postType = getPostTypeFilter();
         $select.attr('data-post-type', postType).data('post-type', postType);
         clearInternalSelection();
         $modeInputs.filter('[value="internal"]').prop('checked', true);
         applyMode('internal');
       });

       // ganti mode manual
       $modeInputs.off('.cffLink');
       $modeInputs.on('change.cffLink', function(){
         var m = $modeInputs.filter(':checked').val() || 'custom';
         applyMode(m);
       });

       $parameter.add($hash).off('.cffLink');
       $parameter.add($hash).on('input.cffLink change.cffLink', function(){
         if (($modeInputs.filter(':checked').val() || 'custom') !== 'internal') return;
         updateInternalUrl();
       });
     });
   }

  function getFieldTitle($field){
    var label = $.trim($field.find('> .cff-label label, > .postbox-header .cff-hndle-label').first().text() || '');
    if (label) return label.replace(/\s*\*$/, '');
    return String($field.data('field-name') || $field.attr('data-field-name') || '');
  }

  function syncMetaboxOrderInput($metabox){
    var order = [];
    $metabox.find('> .cff-metabox-reorder .cff-metabox-reorder-list > .cff-metabox-reorder-item').each(function(){
      var name = String($(this).attr('data-field-name') || '');
      if (name) order.push(name);
    });
    $metabox.find('> .cff-metabox-reorder .cff-metabox-order-input').val(order.join(','));
  }

  function markMetaboxOrderActive($metabox){
    $metabox.find('> .cff-metabox-reorder .cff-metabox-order-active').val('1');
  }

  function buildMetaboxReorderList($metabox){
    var $list = $metabox.find('> .cff-metabox-reorder .cff-metabox-reorder-list').first();
    if (!$list.length) return;

    $list.empty();
    $metabox.find('> .cff-metabox-fields > .cff-field').each(function(){
      var $field = $(this);
      var name = String($field.attr('data-field-name') || '');
      if (!name) return;

      var type = $.trim($field.find('> .cff-label .cff-meta-badge.type, > .postbox-header .cff-meta-badge.type').first().text() || '');
      var title = getFieldTitle($field);
      var $item = $('<li/>', {
        'class': 'cff-metabox-reorder-item',
        'data-field-name': name
      });

      $('<span/>', {
        'class': 'dashicons dashicons-menu cff-metabox-reorder-handle',
        'aria-hidden': 'true'
      }).appendTo($item);
      $('<span/>', {
        'class': 'cff-metabox-reorder-title',
        text: title || name
      }).appendTo($item);
      $('<code/>', {
        'class': 'cff-metabox-reorder-name',
        text: name
      }).appendTo($item);
      if (type) {
        $('<span/>', {
          'class': 'cff-metabox-reorder-type',
          text: type
        }).appendTo($item);
      }

      $list.append($item);
    });

    if ($.fn.sortable) {
      if ($list.data('ui-sortable')) {
        try { $list.sortable('destroy'); } catch(e){}
      }
      $list.sortable({
        handle: '.cff-metabox-reorder-handle',
        items: '> .cff-metabox-reorder-item',
        update: function(){
          markMetaboxOrderActive($metabox);
          syncMetaboxOrderInput($metabox);
          $metabox.closest('form').trigger('change');
        }
      });
    }

    syncMetaboxOrderInput($metabox);
  }

  function setMetaboxView($metabox, mode){
    var reorder = mode === 'reorder';
    $metabox.toggleClass('is-reorder', reorder);
    $metabox.find('> .cff-metabox-reorder').attr('aria-hidden', reorder ? 'false' : 'true');
    $metabox.find('> .cff-metabox-fields').attr('aria-hidden', reorder ? 'true' : 'false');
    if (reorder) {
      markMetaboxOrderActive($metabox);
      syncMetaboxOrderInput($metabox);
    }
  }

  function initMetaboxReorder($scope){
    ($scope && $scope.length ? $scope : $(document)).find('.cff-metabox').each(function(){
      var $metabox = $(this);
      buildMetaboxReorderList($metabox);
      setMetaboxView($metabox, $metabox.find('> .cff-metabox-view .cff-field-view-mode--metabox').is(':checked') ? 'reorder' : 'builder');
    });
  }

  /* -------------------------
   * Field accordion
   * ------------------------- */
  function togglePostbox($field){
    var isClosed = !$field.hasClass('closed');
    $field.toggleClass('closed', isClosed);
    $field.find('> .postbox-header .cff-acc-toggle').attr('aria-expanded', !isClosed);
    $field.children('.inside').toggle(!isClosed);
  }

  $(document).on('click', '.cff-field.cff-postbox > .postbox-header .cff-acc-toggle', function(e){
    e.preventDefault();
    togglePostbox($(this).closest('.cff-field.cff-postbox'));
  });

  $(document).on('click', '.cff-field.cff-postbox > .postbox-header', function(e){
    var $target = $(e.target);
    if ($target.closest('button, a, input, select, textarea, label').length) return;
    togglePostbox($(this).closest('.cff-field.cff-postbox'));
  });

  function syncRepeaterRowExpanded($row){
    $row.find('> .cff-rep-row-head > .cff-rep-left > .cff-rep-toggle')
      .attr('aria-expanded', !$row.hasClass('is-collapsed'));
  }

  function toggleRepeaterRow($row){
    if ($row.data('cff-rep-sorting') || !$row.children('.cff-rep-row-body').length) return;
    $row.toggleClass('is-collapsed');
    syncRepeaterRowExpanded($row);
    refreshRowInvalid($row);
    updateRepeaterToolbar($row.closest('.cff-repeater'));
  }

  /* -------------------------
   * Repeater toolbar (row count, limits, collapse all), "needs attention" marker, invalid-field reveal
   * ------------------------- */
  // A row whose required (or otherwise invalid) fields are still unfilled is marked, so it is visible even when collapsed.
  function refreshRowInvalid($row){
    var invalid = false;
    try { invalid = $row.find(':invalid').length > 0; } catch(e){}
    $row.toggleClass('has-invalid', invalid);
  }

  function updateRepeaterToolbar($rep){
    if (!$rep.length || String($rep.data('layout') || '') === 'gallery') return;
    var $toolbar = $rep.children('.cff-rep-toolbar');
    if (!$toolbar.length) {
      $toolbar = $('<div class="cff-rep-toolbar"><span class="cff-rep-count" role="status" aria-live="polite"></span>'
        + '<span class="cff-rep-bulk" hidden><button type="button" class="button-link cff-rep-collapse-all">Collapse all</button>'
        + '<button type="button" class="button-link cff-rep-expand-all">Expand all</button></span></div>');
      var $anchor = $rep.children('.cff-rep-present').first();
      if ($anchor.length) { $anchor.after($toolbar); } else { $rep.prepend($toolbar); }
    }
    var $rows = getRepeaterRowsWrap($rep).children('.cff-rep-row');
    var count = $rows.length;
    var limits = getRepeaterMinMax($rep);
    var text = count + (limits.max > 0 ? ' / ' + limits.max : '') + (count === 1 && !limits.max ? ' row' : ' rows');
    var note = '';
    if (limits.max > 0 && count >= limits.max) {
      note = ' \u2014 maximum reached';
    } else if (limits.min > 0 && count <= limits.min) {
      note = ' \u2014 minimum ' + limits.min;
    }
    $toolbar.find('.cff-rep-count').text(text + note).toggleClass('is-limit', !!note);

    // Only layouts with a toggle can collapse; offer the bulk buttons when there is something to collapse.
    var $collapsible = $rows.filter(function(){
      return $(this).find('> .cff-rep-row-head > .cff-rep-left > .cff-rep-toggle').length > 0;
    });
    var collapsed = $collapsible.filter('.is-collapsed').length;
    $toolbar.find('.cff-rep-bulk').prop('hidden', $collapsible.length < 2);
    $toolbar.find('.cff-rep-collapse-all').prop('disabled', collapsed === $collapsible.length);
    $toolbar.find('.cff-rep-expand-all').prop('disabled', collapsed === 0);
    $rows.filter('.is-collapsed').each(function(){ refreshRowInvalid($(this)); });
  }

  function setRepeaterRowsCollapsed($rep, collapsed){
    getRepeaterRowsWrap($rep).children('.cff-rep-row').each(function(){
      var $row = $(this);
      if (!$row.children('.cff-rep-row-body').length) return;
      if (!$row.find('> .cff-rep-row-head > .cff-rep-left > .cff-rep-toggle').length) return;
      $row.toggleClass('is-collapsed', collapsed);
      syncRepeaterRowExpanded($row);
      refreshRowInvalid($row);
    });
    updateRepeaterToolbar($rep);
  }

  $(document).on('click.cffRepBulk', '.cff-rep-collapse-all, .cff-rep-expand-all', function(e){
    e.preventDefault();
    setRepeaterRowsCollapsed($(this).closest('.cff-repeater'), $(this).hasClass('cff-rep-collapse-all'));
  });

  // Native validation cannot focus a required field inside a collapsed row or a closed field: the browser then blocks
  // Update without any visible message. Open whatever hides an invalid field so the browser can focus it and explain.
  function revealInvalidField($field){
    $field.parents('.cff-field.cff-postbox.closed').each(function(){ togglePostbox($(this)); });
    $field.parents('.cff-rep-row').each(function(){
      var $row = $(this);
      if ($row.hasClass('is-collapsed')) {
        $row.removeClass('is-collapsed');
        syncRepeaterRowExpanded($row);
      }
      $row.addClass('has-invalid');
    });
    $field.parents('.cff-repeater').each(function(){ updateRepeaterToolbar($(this)); });
  }

  // "invalid" does not bubble, so listen while the event travels down.
  document.addEventListener('invalid', function(event){
    var $field = $(event.target);
    if ($field.closest('.cff-metabox, .cff-repeater, .cff-field').length) revealInvalidField($field);
  }, true);

  // Typing: refresh the row title and the attention marker shortly after the last keystroke.
  $(document).on('input.cffRowState change.cffRowState', '.cff-rep-row :input', function(){
    var $row = $(this).closest('.cff-rep-row');
    window.clearTimeout($row.data('cffRowStateTimer'));
    $row.data('cffRowStateTimer', window.setTimeout(function(){
      refreshRepeaterRowTitle($row);
      $row.parents('.cff-rep-row').addBack().each(function(){ refreshRowInvalid($(this)); });
    }, 120));
  });

  $(document).on('click', '.cff-rep-toggle', function(e){
    e.preventDefault();
    toggleRepeaterRow($(this).closest('.cff-rep-row'));
  });

  $(document).on('click', '.cff-rep-row-head', function(e){
    if ($(e.target).closest('.cff-rep-row-head')[0] !== this) return;
    if ($(e.target).closest('button, a, input, select, textarea, label, [role="button"], [contenteditable], .cff-rep-drag').length) return;
    // Simple, gallery and table layouts have no collapse control.
    if (!$(this).find('> .cff-rep-left > .cff-rep-toggle').length) return;
    toggleRepeaterRow($(this).closest('.cff-rep-row'));
  });

  /* -------------------------
   * Sortable + reindex
   * ------------------------- */
  function initSortable($rows){
    if (!$.fn.sortable || !$rows.length) return;

    if ($rows.data('ui-sortable')) {
      try { $rows.sortable('destroy'); } catch(e){}
    }

    $rows.sortable({
      handle: '.cff-rep-drag',
      items: '> .cff-rep-row',
      start: function(event, ui){ ui.item.data('cff-rep-sorting', true); },
      stop: function(event, ui){
        // Ignore the click that can follow the mouseup ending a drag.
        setTimeout(function(){ ui.item.removeData('cff-rep-sorting'); }, 0);
      },
      update: function(){
        var $rep = $rows.closest('.cff-repeater');
        reindexRepeater($rep);
      }
    });
  }

  function reindexRepeater($rep){
    var parent = String($rep.data('field') || '');
    if (!parent) {
      var presentName = $rep.find('> .cff-rep-present').attr('name') || '';
      var mParent = presentName.match(/\[([^\[\]]+)\]\[__cff_present\]$/);
      if (mParent && mParent[1]) parent = String(mParent[1]);
    }
    if (!parent) return;

    var $rowsWrap = getRepeaterRowsWrap($rep);
    $rowsWrap.children('.cff-rep-row').each(function(newIndex){
      var $row = $(this);

      // ambil oldIndex dari data-i atau dari name pertama
      var oldIndex = $row.attr('data-i');
      if (oldIndex == null || oldIndex === '') {
        var n = $row.find('[name^="cff_values['+parent+']["]').first().attr('name') || '';
        var m = n.match(new RegExp('cff_values\\['+escapeReg(parent)+'\\]\\[(\\d+)\\]'));
        oldIndex = m ? m[1] : '';
      }

      // matikan editor dulu sebelum ubah id/name
      window.cffRemoveWysiwyg($row);

      $row.attr('data-i', newIndex);

      // update name: [parent][old] -> [parent][new]
      if (oldIndex !== '') {
        var pat = new RegExp('\\['+escapeReg(parent)+'\\]\\['+escapeReg(oldIndex)+'\\]', 'g');
        $row.find('[name]').each(function(){
          var name = $(this).attr('name');
          if (!name) return;
          $(this).attr('name', name.replace(pat, '['+parent+']['+newIndex+']'));
        });
      }

      syncWysiwygIds($row);

      // hidupkan lagi editor
      window.cffInitWysiwyg($row);
    });

    updateRepeaterRowTitles($rep);
    $rep.closest('form').trigger('change');
  }

  function getRepeaterMinMax($rep){
    var min = parseInt($rep.data('min'), 10);
    var max = parseInt($rep.data('max'), 10);
    if (isNaN(min) || min < 0) min = 0;
    if (isNaN(max) || max < 0) max = 0;
    if (max > 0 && max < min) max = min;
    return { min: min, max: max };
  }

  function getRepeaterRowLabelValue($row, rowLabelField){
    if (!rowLabelField) return '';
    var escaped = escapeReg(rowLabelField);
    var $candidate = $row.find(
      ':input[name$="[' + rowLabelField + ']"], :input[name$="[' + rowLabelField + '][]"]'
    ).not('[type=hidden]').first();
    if (!$candidate.length) {
      $candidate = $row.find(':input[name]').filter(function(){
        var name = $(this).attr('name') || '';
        return new RegExp('\\[' + escaped + '\\](?:\\[\\])?$').test(name);
      }).not('[type=hidden]').first();
    }
    if (!$candidate.length) return '';

    if ($candidate.is(':checkbox')) {
      if ($candidate.attr('name') && /\[\]$/.test($candidate.attr('name'))) {
        var out = [];
        $row.find(':checkbox[name="' + $candidate.attr('name') + '"]:checked').each(function(){
          out.push($(this).val());
        });
        return out.join(', ');
      }
      return $candidate.is(':checked') ? ($candidate.val() || '1') : '';
    }
    if ($candidate.is(':radio')) {
      var radioName = $candidate.attr('name') || '';
      return $row.find(':radio[name="' + radioName + '"]:checked').val() || '';
    }
    var value = $candidate.val();
    if (Array.isArray(value)) {
      value = value.join(', ');
    }
    return $.trim(String(value || ''));
  }

  // Without a label field the first filled text or textarea sub field names the row (same rule as cff_build_repeater_row_title).
  function getRepeaterAutoLabel($row){
    var label = '';
    $row.find('.cff-subfield-input').filter(function(){
      return $(this).closest('.cff-rep-row')[0] === $row[0];
    }).each(function(){
      var $field = $(this);
      if (!$field.is('.cff-subfield-type-text, .cff-subfield-type-textarea')) return;
      var value = $.trim(String($field.find(':input[name]').not('[type=hidden]').first().val() || '')).replace(/\s+/g, ' ');
      if (!value) return;
      label = value.length > 60 ? value.slice(0, 59) + '\u2026' : value;
      return false;
    });
    return label;
  }

  function buildRepeaterRowTitle($rep, $row, index){
    var rowLabelField = String($rep.data('row-label') || '');
    var title = 'Row ' + (index + 1);
    var labelValue = rowLabelField ? getRepeaterRowLabelValue($row, rowLabelField) : getRepeaterAutoLabel($row);
    return labelValue ? title + ': ' + labelValue : title;
  }

  function refreshRepeaterRowTitle($row){
    var $rep = $row.closest('.cff-repeater');
    if (!$rep.length || String($rep.data('layout') || '') === 'table') return;
    var index = $row.parent().children('.cff-rep-row').index($row);
    $row.find('> .cff-rep-row-head .cff-rep-row-title').text(buildRepeaterRowTitle($rep, $row, index));
  }

  function updateRepeaterRowTitles($rep){
    if (String($rep.data('layout') || '') === 'table') return;
    getRepeaterRowsWrap($rep).children('.cff-rep-row').each(function(index){
      var $row = $(this);
      $row.find('> .cff-rep-row-head .cff-rep-row-title').text(buildRepeaterRowTitle($rep, $row, index));
      syncRepeaterRowExpanded($row);
    });
  }

  function createRepeaterRowFromTemplate($rep){
    var tpl = $rep.children('.cff-rep-template').first().html();
    if (!tpl) return $();

    var $rows = getRepeaterRowsWrap($rep);
    var idx = $rows.children('.cff-rep-row').length;
    tpl = cffReplaceAll(tpl, '__INDEX__', String(idx));
    tpl = cffReplaceAll(tpl, '__ROWID__', generateRowId());
    var layout = String($rep.data('layout') || '');
    var $new = $(tpl);
    if (layout === 'table') {
      $new = $new.find('.cff-rep-row').first();
    }

    var collapseDefault = String($rep.data('collapsed-default') || '') === '1';
    if (collapseDefault && layout !== 'simple' && layout !== 'gallery' && layout !== 'table') {
      $new.addClass('is-collapsed');
    }

    $rows.append($new);
    initSortable($rows);
    $new.find('.cff-rep-rows').each(function(){
      initSortable($(this));
    });
    $new.find('.cff-repeater').each(function(){
      var $nestedRep = $(this);
      ensureRepeaterMinRows($nestedRep);
      updateRepeaterRowTitles($nestedRep);
      updateRepeaterControls($nestedRep);
    });
    $new.find('.cff-gallery').each(function(){
      initGallerySortable($(this));
    });
    window.cffInitWysiwyg($new);
    initLinkPickers($new);
    if (window.cffInitSelect2) window.cffInitSelect2($new);
    $(document).trigger('cff:refresh', [$new]);
    updateRepeaterRowTitles($rep);
    return $new;
  }

  function ensureRepeaterRowIds($scope){
    ($scope && $scope.length ? $scope : $(document)).find('.cff-rep-row').each(function(){
      var $row = $(this);
      var rowId = String($row.attr('data-row-id') || '');
      if (!rowId) rowId = generateRowId();
      $row.attr('data-row-id', rowId);

      var $input = $row.find('.cff-row-id').first();
      if (!$input.length) {
        return;
      }
      $input.val(rowId);
    });
  }

  function ensureFlexibleRowIds($scope){
    ($scope && $scope.length ? $scope : $(document)).find('.cff-flex-row').each(function(){
      var $row = $(this);
      var rowId = String($row.attr('data-row-id') || '');
      if (!rowId) rowId = generateRowId();
      $row.attr('data-row-id', rowId);

      var $input = $row.find('> .cff-row-id').first();
      if ($input.length) {
        $input.val(rowId);
      }
    });
  }

  function initFlexibleSortable($rows){
    if (!$.fn.sortable || !$rows.length) return;

    if ($rows.data('ui-sortable')) {
      try { $rows.sortable('destroy'); } catch(e){}
    }

    $rows.sortable({
      handle: '.cff-flex-head',
      items: '> .cff-flex-row',
      update: function(){
        var $flex = $rows.closest('.cff-flexible');
        reindexFlexible($flex);
      }
    });
  }

  function reindexFlexible($flex){
    var parent = String($flex.data('field') || '');
    if (!parent) return;

    var $rowsWrap = $flex.children('.cff-flex-rows').first();
    $rowsWrap.children('.cff-flex-row').each(function(newIndex){
      var $row = $(this);
      var oldIndex = $row.attr('data-i');
      if (oldIndex == null || oldIndex === '') {
        var n = $row.find('[name^="cff_values[' + parent + ']["]').first().attr('name') || '';
        var m = n.match(new RegExp('cff_values\\[' + escapeReg(parent) + '\\]\\[(\\d+)\\]'));
        oldIndex = m ? m[1] : '';
      }

      window.cffRemoveWysiwyg($row);
      $row.attr('data-i', newIndex);

      if (oldIndex !== '') {
        var pat = new RegExp('\\[' + escapeReg(parent) + '\\]\\[' + escapeReg(oldIndex) + '\\]', 'g');
        $row.find('[name]').each(function(){
          var name = $(this).attr('name');
          if (!name) return;
          $(this).attr('name', name.replace(pat, '[' + parent + '][' + newIndex + ']'));
        });
      }

      syncWysiwygIds($row);

      window.cffInitWysiwyg($row);
    });

    $flex.closest('form').trigger('change');
  }

  function createFlexibleRowFromTemplate($flex, layout){
    layout = String(layout || '');
    if (!layout) return $();

    var $tpl = $flex.find('.cff-flex-template[data-layout="' + layout + '"]').first();
    var tpl = $tpl.length ? $tpl.html() : '';
    if (!tpl) return $();

    var $rows = $flex.children('.cff-flex-rows').first();
    var idx = $rows.children('.cff-flex-row').length;
    tpl = cffReplaceAll(tpl, '__INDEX__', String(idx));
    tpl = cffReplaceAll(tpl, '__ROWID__', generateRowId());
    var $new = $(tpl);

    $rows.append($new);
    ensureFlexibleRowIds($new);
    initFlexibleSortable($rows);
    $new.find('.cff-gallery').each(function(){
      initGallerySortable($(this));
    });
    window.cffInitWysiwyg($new);
    initLinkPickers($new);
    if (window.cffInitSelect2) window.cffInitSelect2($new);
    $(document).trigger('cff:refresh', [$new]);
    return $new;
  }

  function copyRepeaterRowValues($sourceRow, $targetRow){
    if (!$sourceRow.length || !$targetRow.length) return;

    if (window.tinymce) {
      try { tinymce.triggerSave(); } catch(e){}
    }

    var $srcInputs = $sourceRow.find(':input[name]').not('.select2-search__field');
    var $dstInputs = $targetRow.find(':input[name]').not('.select2-search__field');
    var limit = Math.min($srcInputs.length, $dstInputs.length);

    for (var i = 0; i < limit; i++) {
      var $src = $($srcInputs[i]);
      var $dst = $($dstInputs[i]);
      var tag = ($dst.prop('tagName') || '').toLowerCase();
      var type = ($dst.attr('type') || '').toLowerCase();

      if (tag === 'select') {
        // AJAX select2 options only exist in the source row; copy them over.
        $src.find('option:selected').each(function(){
          var value = String($(this).val());
          var exists = $dst.find('option').filter(function(){ return String($(this).val()) === value; }).length;
          if (!exists) $dst.append($(this).clone());
        });
        $dst.val($src.val());
        $dst.trigger('change');
        continue;
      }
      if (type === 'checkbox' || type === 'radio') {
        $dst.prop('checked', $src.is(':checked'));
        $dst.trigger('change');
        continue;
      }
      $dst.val($src.val());
    }
  }

  function ensureRepeaterMinRows($rep){
    var limits = getRepeaterMinMax($rep);
    var $rows = getRepeaterRowsWrap($rep);
    var guard = 0;
    while ($rows.children('.cff-rep-row').length < limits.min && guard < 100) {
      createRepeaterRowFromTemplate($rep);
      guard++;
    }
  }


  function updateRepeaterControls($rep){
    var $rowsWrap = getRepeaterRowsWrap($rep);
    var count = $rowsWrap.children('.cff-rep-row').length;
    var limits = getRepeaterMinMax($rep);
    var min = limits.min;
    var max = limits.max;
    var canRemove = count > min;

    // --- ADD: disable kalau sudah max (kecuali max=0 unlimited)
    var canAdd = (!max || count < max);

    $rowsWrap.children('.cff-rep-row').find('> .cff-rep-row-head .cff-rep-remove').each(function(){
      $(this)
        .toggleClass('is-disabled', !canRemove)
        .attr('aria-disabled', canRemove ? null : 'true');
      try { $(this).prop('disabled', !canRemove); } catch(e){}
      setLimitTitle($(this), !canRemove, 'Minimum number of rows reached');
    });
    $rowsWrap.children('.cff-rep-row').find('> .cff-rep-row-head .cff-rep-clone').each(function(){
      $(this)
        .toggleClass('is-disabled', !canAdd)
        .attr('aria-disabled', canAdd ? null : 'true');
      try { $(this).prop('disabled', !canAdd); } catch(e){}
      setLimitTitle($(this), !canAdd, 'Maximum number of rows reached');
    });

    $rep.children('p').find('> .cff-rep-add').each(function(){
      $(this)
        .toggleClass('is-disabled', !canAdd)
        .attr('aria-disabled', canAdd ? null : 'true');
      try { $(this).prop('disabled', !canAdd); } catch(e){}
    });

    setLimitTitle($rep.children('p').find('> .cff-rep-add'), !canAdd && !!max, 'Maximum number of rows reached');
    updateRepeaterToolbar($rep);
  }

  // A disabled button says why; its own tooltip comes back once it is enabled again.
  function setLimitTitle($button, limited, message){
    if (limited) {
      if ($button.data('cffTitle') === undefined) { $button.data('cffTitle', $button.attr('title') || ''); }
      $button.attr('title', message);
    } else if ($button.data('cffTitle') !== undefined) {
      var original = $button.data('cffTitle');
      if (original) { $button.attr('title', original); } else { $button.removeAttr('title'); }
      $button.removeData('cffTitle');
    }
  }


  /* -------------------------
   * INIT existing
   * ------------------------- */
  $('.cff-rep-rows').each(function(){
    initSortable($(this));
  });
  ensureRepeaterRowIds($(document));
  $('.cff-flex-rows').each(function(){
    initFlexibleSortable($(this));
  });
  $('.cff-gallery').each(function(){
    initGallerySortable($(this));
  });
  ensureFlexibleRowIds($(document));
  window.cffInitWysiwyg($(document)); // sekali saja
  initLinkPickers($(document));
  initMetaboxReorder($(document));

  $('.cff-repeater').each(function(){
    var $rep = $(this);
    ensureRepeaterMinRows($rep);
    updateRepeaterRowTitles($rep);
    updateRepeaterControls($rep);
  });


  /* -------------------------
   * ADD / REMOVE (single handler each)
   * ------------------------- */
  $(document)
    .off('click.cffRepAdd', '.cff-rep-add')
    .on('click.cffRepAdd', '.cff-rep-add', function(e){
      e.preventDefault();

      var $rep = $(this).closest('.cff-repeater');
      var limits = getRepeaterMinMax($rep);
      var count = getRepeaterRowsWrap($rep).children('.cff-rep-row').length;
      if (limits.max > 0 && count >= limits.max) return;

      createRepeaterRowFromTemplate($rep);

      updateRepeaterControls($rep);

      $rep.closest('form').trigger('change');
    });

  $(document)
    .off('click.cffRepRemove', '.cff-rep-remove')
    .on('click.cffRepRemove', '.cff-rep-remove', function(e){
      e.preventDefault();

      var $rep = $(this).closest('.cff-repeater');
      var $row = $(this).closest('.cff-rep-row');
      var limits = getRepeaterMinMax($rep);
      var count = getRepeaterRowsWrap($rep).children('.cff-rep-row').length;
      if (count <= limits.min) return;
      confirmRemoveRow({
        title: 'Delete row',
        message: 'Delete this row?',
        onConfirm: function(){
          window.cffRemoveWysiwyg($row);
          $row.remove();
          reindexRepeater($rep);
          updateRepeaterControls($rep);
          $rep.closest('form').trigger('change');
        }
      });
    });

  $(document)
    .off('click.cffRepClone', '.cff-rep-clone')
    .on('click.cffRepClone', '.cff-rep-clone', function(e){
      e.preventDefault();
      var $rep = $(this).closest('.cff-repeater');
      var $source = $(this).closest('.cff-rep-row');
      var limits = getRepeaterMinMax($rep);
      var count = getRepeaterRowsWrap($rep).children('.cff-rep-row').length;
      if (limits.max > 0 && count >= limits.max) return;

      var $new = createRepeaterRowFromTemplate($rep);
      if ($new.length) {
        copyRepeaterRowValues($source, $new);
        var newRowId = generateRowId();
        $new.attr('data-row-id', newRowId);
        $new.find('.cff-row-id').first().val(newRowId);
      }
      updateRepeaterRowTitles($rep);
      updateRepeaterControls($rep);
      $rep.closest('form').trigger('change');
    });

  $(document).on('input.cffRepLabel change.cffRepLabel', '.cff-repeater .cff-rep-row :input', function(){
    var $rep = $(this).closest('.cff-repeater');
    updateRepeaterRowTitles($rep);
  });

  // "Add Row" opens a menu of the field's layouts; picking one appends that layout.
  // Fixed positioning keeps the menu clear of the field card's overflow clipping.
  function positionFlexMenu($add){
    var toggle = $add.children('.cff-flex-add-toggle')[0];
    var menu = $add.children('.cff-flex-menu')[0];
    if (!toggle || !menu || menu.hidden) return;
    var rect = toggle.getBoundingClientRect();
    var height = menu.offsetHeight;
    var width = menu.offsetWidth;
    var below = rect.top - height - 12 < 40 && window.innerHeight - rect.bottom > rect.top;
    var left = Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8));
    menu.style.left = left + 'px';
    menu.style.top = (below ? rect.bottom + 12 : rect.top - height - 12) + 'px';
    menu.style.setProperty('--cff-flex-arrow-x', (rect.left + rect.width / 2 - left) + 'px');
    menu.classList.toggle('is-below', below);
  }

  function setFlexMenu($add, open){
    var $toggle = $add.children('.cff-flex-add-toggle');
    var $menu = $add.children('.cff-flex-menu');
    $menu.prop('hidden', !open);
    $toggle.attr('aria-expanded', open ? 'true' : 'false');
    if (open) {
      positionFlexMenu($add);
      $menu.children('.cff-flex-menu-item').first().trigger('focus');
    }
  }

  function repositionFlexMenus(){
    $('.cff-flex-add').each(function(){ positionFlexMenu($(this)); });
  }
  window.addEventListener('scroll', repositionFlexMenus, true);
  window.addEventListener('resize', repositionFlexMenus);

  function closeFlexMenus($except){
    $('.cff-flex-add').not($except || $()).each(function(){
      if (!$(this).children('.cff-flex-menu').prop('hidden')) setFlexMenu($(this), false);
    });
  }

  $(document)
    .off('click.cffFlexAdd', '.cff-flex-add-toggle')
    .on('click.cffFlexAdd', '.cff-flex-add-toggle', function(e){
      e.preventDefault();
      var $add = $(this).closest('.cff-flex-add');
      closeFlexMenus($add);
      setFlexMenu($add, $add.children('.cff-flex-menu').prop('hidden'));
    })
    .off('click.cffFlexPick', '.cff-flex-menu-item')
    .on('click.cffFlexPick', '.cff-flex-menu-item', function(e){
      e.preventDefault();
      var $add = $(this).closest('.cff-flex-add');
      var $flex = $add.closest('.cff-flexible');
      setFlexMenu($add, false);
      var $new = createFlexibleRowFromTemplate($flex, $(this).attr('data-layout') || '');
      $add.children('.cff-flex-add-toggle').trigger('focus');
      if ($new.length) {
        $new.find(':input:visible').first().trigger('focus');
        $flex.closest('form').trigger('change');
      }
    })
    .off('keydown.cffFlexMenu', '.cff-flex-menu')
    .on('keydown.cffFlexMenu', '.cff-flex-menu', function(e){
      var $items = $(this).children('.cff-flex-menu-item');
      var index = $items.index(document.activeElement);
      if (e.key === 'Escape') {
        e.preventDefault();
        var $add = $(this).closest('.cff-flex-add');
        setFlexMenu($add, false);
        $add.children('.cff-flex-add-toggle').trigger('focus');
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        var next = (index + (e.key === 'ArrowDown' ? 1 : -1) + $items.length) % $items.length;
        $items.eq(next).trigger('focus');
      } else if (e.key === 'Home' || e.key === 'End') {
        e.preventDefault();
        $items.eq(e.key === 'Home' ? 0 : $items.length - 1).trigger('focus');
      } else if (e.key === 'Tab') {
        setFlexMenu($(this).closest('.cff-flex-add'), false);
      }
    })
    .off('click.cffFlexOutside')
    .on('click.cffFlexOutside', function(e){
      if (!$(e.target).closest('.cff-flex-add').length) closeFlexMenus();
    });

  $(document)
    .off('click.cffFlexRemove', '.cff-flex-remove')
    .on('click.cffFlexRemove', '.cff-flex-remove', function(e){
      e.preventDefault();
      var $flex = $(this).closest('.cff-flexible');
      var $row = $(this).closest('.cff-flex-row');
      confirmRemoveRow({
        title: 'Delete layout row',
        message: 'Delete this layout row?',
        onConfirm: function(){
          window.cffRemoveWysiwyg($row);
          $row.remove();
          reindexFlexible($flex);
        }
      });
    });

  $(document)
    .off('change.cffSectionHide', '.cff-section-hide-toggle')
    .on('change.cffSectionHide', '.cff-section-hide-toggle', function(){
      var hidden = $(this).is(':checked');
      var $field = $(this).closest('.cff-field');
      $field.toggleClass('cff-section-hidden', hidden);
      $field.children('[data-cff-section-body="1"]').attr('style', hidden ? 'display:none!important' : '');
      $field.closest('form').trigger('change');
    });

  $(document)
    .off('change.cffMetaboxView', '.cff-field-view-mode--metabox')
    .on('change.cffMetaboxView', '.cff-field-view-mode--metabox', function(){
      setMetaboxView($(this).closest('.cff-metabox'), $(this).is(':checked') ? 'reorder' : 'builder');
    });

  /* -------------------------
   * Sync TinyMCE to textarea before submit
   * ------------------------- */
  $(document).on('submit.cffTinymceSave', '#post', function(){
    if (window.tinymce) {
      try { tinymce.triggerSave(); } catch(e){}
    }
  });

});

/* Server-side validation before saving. Errors come back keyed by input name prefix, which each field
   wrapper carries as data-cff-path; Save Draft and Preview are not validated. */
jQuery(function($){
  if (!window.CFFP || !CFFP.ajax || !$('[data-cff-path]').length) return;

  function wrapperPath(el){
    var original = el.getAttribute('data-cff-path') || '';
    var depth = (original.match(/\[/g) || []).length;
    // Rows can be reordered after render; read the live index from the wrapper's own inputs.
    var input = el.querySelector('[name^="cff_values["]');
    if (!input) return original;
    var parts = input.name.match(/\[[^\]]*\]/g) || [];
    return parts.length >= depth ? 'cff_values' + parts.slice(0, depth).join('') : original;
  }

  function isHidden(el){
    return el.style.display === 'none' || el.hidden || el.classList.contains('cff-section-hidden') || el.classList.contains('cff-field-hidden');
  }

  function postId(){
    var id = $('#post_ID').val();
    if (!id && window.wp && wp.data && wp.data.select('core/editor')) id = wp.data.select('core/editor').getCurrentPostId();
    return id;
  }

  function clearErrors(){
    $('.cff-validation-notice').remove();
    $('.cff-has-error').removeClass('cff-has-error');
    $('.cff-error-message').remove();
  }

  function showErrors(errors){
    clearErrors();
    var byPath = {};
    $('[data-cff-path]').each(function(){ byPath[wrapperPath(this)] = this; });
    var $first = $();
    var count = 0;
    $.each(errors, function(path, message){
      var el = byPath[path];
      if (!el) return;
      count++;
      var $wrap = $(el).addClass('cff-has-error');
      $wrap.trigger('cff:reveal');
      // Reveal the field: open closed postboxes and collapsed repeater rows around it.
      $wrap.parents('.cff-postbox.closed').addBack('.cff-postbox.closed').removeClass('closed')
        .find('> .postbox-header .cff-acc-toggle').attr('aria-expanded', 'true');
      $wrap.parents('.cff-rep-row.is-collapsed').removeClass('is-collapsed');
      var $target = $wrap.children('.cff-input').first();
      if (!$target.length) $target = $wrap;
      $('<p class="cff-error-message" role="alert"></p>').text(message).appendTo($target);
      if (!$first.length) $first = $wrap;
    });
    if (!count) return;
    var text = count === 1 ? 'Validation failed. 1 field requires attention.' : 'Validation failed. ' + count + ' fields require attention.';
    var $notice = $('<div class="notice notice-error cff-validation-notice" role="alert"><p></p></div>');
    $notice.find('p').text(text);
    var $anchor = $('.wp-header-end').first();
    if ($anchor.length) $anchor.after($notice); else $('.cff-metabox').first().before($notice);
    $first[0].scrollIntoView({ block: 'center' });
    $first.find(':input:visible').first().trigger('focus');
  }

  function validate(){
    if (window.tinymce) { try { tinymce.triggerSave(); } catch (e) {} }
    var skip = [];
    $('[data-cff-path]').each(function(){ if (isHidden(this)) skip.push(wrapperPath(this)); });
    return $.post(CFFP.ajax, {
      action: 'cff_validate_values',
      nonce: CFFP.nonce,
      post_id: postId(),
      form: $('.cff-metabox').find(':input').serialize(),
      skip: skip
    });
  }

  $(document).on('input change', '.cff-has-error :input', function(){
    var $wrap = $(this).closest('.cff-has-error');
    $wrap.removeClass('cff-has-error');
    $wrap.find('.cff-error-message').filter(function(){
      return $(this).closest('[data-cff-path]')[0] === $wrap[0];
    }).remove();
  });

  // Classic editor: hold the submit, validate, then resubmit with the same button.
  var validated = false;
  var $form = $('form#post');
  $form.on('submit.cffValidate', function(event){
    if (validated) return;
    var submitter = event.originalEvent && event.originalEvent.submitter;
    if (submitter && (submitter.id === 'save-post' || submitter.id === 'post-preview' || submitter.name === 'wp-preview')) return;
    if ($('#wp-preview').val() === 'dopreview') return;
    event.preventDefault();
    var form = this;
    function resubmit(){
      validated = true;
      if (form.requestSubmit && submitter) form.requestSubmit(submitter);
      else {
        if (submitter && submitter.name) $('<input type="hidden">').attr('name', submitter.name).val(submitter.value).appendTo(form);
        form.submit();
      }
    }
    validate().done(function(res){
      if (res && res.success && res.data && !res.data.valid) {
        showErrors(res.data.errors || {});
        // Undo WordPress' busy state so the author can fix the fields and try again.
        $('#publishing-action .spinner, #save-action .spinner').removeClass('is-active');
        $('#publish, #save-post').removeClass('disabled');
        return;
      }
      clearErrors();
      resubmit();
    }).fail(resubmit);
  });

  // Block editor: cancel the save from the pre-save filter when fields are invalid.
  if (!$form.length && window.wp && wp.hooks && wp.data && wp.data.select('core/editor')) {
    wp.hooks.addFilter('editor.preSavePost', 'cff/validate', function(edits, options){
      if (options && (options.isAutosave || options.isPreview)) return edits;
      var status = wp.data.select('core/editor').getEditedPostAttribute('status');
      if (status === 'draft' || status === 'auto-draft') return edits;
      return new Promise(function(resolve, reject){
        validate().done(function(res){
          if (res && res.success && res.data && !res.data.valid) {
            showErrors(res.data.errors || {});
            reject(new Error('Validation failed. Please fix the highlighted fields.'));
            return;
          }
          clearErrors();
          resolve(edits);
        }).fail(function(){ resolve(edits); });
      });
    });
  }
});

/* Range, tab and accordion fields. Tabs and accordions are markers in the flat field list, so per-post field
   reordering keeps working; membership is recomputed from DOM order whenever the layout is applied. */
jQuery(function($){
  $(document).on('input change', '.cff-range-slider', function(){
    $(this).siblings('.cff-range-value').val(this.value).trigger('change');
  });
  $(document).on('input', '.cff-range-value', function(){
    if (this.value !== '') $(this).siblings('.cff-range-slider').val(this.value);
  });

  function isMarker($el){ return $el.is('.cff-field-tab, .cff-field-accordion'); }

  function applyLayout($fields){
    var $children = $fields.children('.cff-field');
    var $tabs = $children.filter('.cff-field-tab');
    var $nav = $fields.children('.cff-field-tabs');
    if ($tabs.length) {
      if (!$nav.length) {
        $nav = $('<div class="cff-field-tabs" role="tablist"></div>');
      }
      var active = Math.min(parseInt($fields.attr('data-cff-active-tab') || '0', 10) || 0, $tabs.length - 1);
      $nav.empty();
      $tabs.each(function(index){
        $('<button type="button" role="tab" class="cff-field-tab-button"></button>')
          .text($(this).find('.cff-tab-label').text())
          .attr('aria-selected', index === active ? 'true' : 'false')
          .toggleClass('is-active', index === active)
          .attr('data-tab-index', index)
          .appendTo($nav);
      });
      $tabs.first().before($nav);
      var tabIndex = -1;
      var accordionOpen = true;
      $children.each(function(){
        var $el = $(this);
        if ($el.hasClass('cff-field-tab')) { tabIndex++; accordionOpen = true; return; }
        $el.toggleClass('cff-tab-hidden', tabIndex !== -1 && tabIndex !== active);
        if ($el.hasClass('cff-field-accordion')) { accordionOpen = $el.hasClass('is-open'); return; }
        $el.toggleClass('cff-accordion-hidden', !accordionOpen);
      });
      return;
    }
    $nav.remove();
    var open = true;
    $children.each(function(){
      var $el = $(this);
      if ($el.hasClass('cff-field-accordion')) { open = $el.hasClass('is-open'); return; }
      if (!isMarker($el)) $el.toggleClass('cff-accordion-hidden', !open);
    });
  }

  function applyAll(){
    $('.cff-metabox-fields').each(function(){ applyLayout($(this)); });
  }

  $(document).on('click', '.cff-field-tab-button', function(){
    var $fields = $(this).closest('.cff-metabox-fields');
    $fields.attr('data-cff-active-tab', $(this).attr('data-tab-index'));
    applyLayout($fields);
    $fields.children('.cff-field-tabs').children('.is-active').trigger('focus');
  });

  $(document).on('keydown', '.cff-field-tab-button', function(e){
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    var $buttons = $(this).parent().children();
    var next = ($buttons.index(this) + (e.key === 'ArrowRight' ? 1 : -1) + $buttons.length) % $buttons.length;
    $buttons.eq(next).trigger('click');
  });

  $(document).on('click', '.cff-accordion-toggle', function(){
    var $marker = $(this).closest('.cff-field-accordion');
    var open = !$marker.hasClass('is-open');
    $marker.toggleClass('is-open', open);
    $(this).attr('aria-expanded', open ? 'true' : 'false');
    applyLayout($marker.closest('.cff-metabox-fields'));
  });

  // Validation errors: reveal the tab or accordion that holds the field.
  $(document).on('cff:reveal', '.cff-field', function(){
    var $field = $(this).closest('.cff-metabox-fields > .cff-field');
    var $fields = $field.parent();
    if ($field.hasClass('cff-tab-hidden')) {
      var tabIndex = $field.prevAll('.cff-field-tab').length - 1;
      $fields.attr('data-cff-active-tab', Math.max(0, tabIndex));
    }
    if ($field.hasClass('cff-accordion-hidden')) {
      $field.prevAll('.cff-field-accordion').first().addClass('is-open').find('.cff-accordion-toggle').attr('aria-expanded', 'true');
    }
    applyLayout($fields);
  });

  // Field order can change in the per-post Reorder view; re-apply when returning to the editor.
  $(document).on('change', '.cff-field-view-mode--metabox', function(){ setTimeout(applyAll, 0); });
  applyAll();
});
