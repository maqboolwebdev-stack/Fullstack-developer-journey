/// <reference path="./global.d.ts" />
// @ts-check

import { NotAvailable } from './errors.js';

export class TranslationService {
  /**
   * Creates a new service
   * @param {ExternalApi} api the original api
   */
  constructor(api) {
    this.api = api;
  }

  /**
   * 1. Attempts to retrieve the translation for the given text.
   * - Returns whichever translation can be retrieved, regardless of quality
   * - Forwards any error from the translation api
   *
   * @param {string} text
   * @returns {Promise<string>}
   */
  free(text) {
    return this.api.fetch(text).then(({ translation }) => translation);
  }

  /**
   * 2. Batch translates the given texts using the free service.
   * - Resolves all the translations (in the same order), if they all succeed
   * - Rejects with the first error that is encountered
   * - Rejects with a BatchIsEmpty error if no texts are given
   *
   * @param {string[]} texts
   * @returns {Promise<string[]>}
   */
  batch(texts) {
    if (texts.length === 0) {
      return Promise.reject(new BatchIsEmpty());
    }

    return Promise.all(texts.map((text) => this.free(text)));
  }

  /**
   * 3. Requests the service for some text to be translated.
   * Note: the request service is flaky, and it may take up to three times
   * for it to accept the request.
   *
   * @param {string} text
   * @param {number} [retriesLeft=2]
   * @returns {Promise<void>}
   */
  request(text, retriesLeft = 2) {
    return new Promise((resolve, reject) => {
      this.api.request(text, (error) => {
        if (!error) {
          resolve();
        } else if (retriesLeft > 0) {
          resolve(this.request(text, retriesLeft - 1));
        } else {
          reject(error);
        }
      });
    });
  }

  /**
   * 4. Retrieves the translation for the given text.
   * - Rejects with an error if the quality cannot be met
   * - Requests a translation if the translation is not available, then retries
   *
   * @param {string} text
   * @param {number} minimumQuality
   * @returns {Promise<string>}
   */
  premium(text, minimumQuality) {
    return this.api
      .fetch(text)
      .catch((error) => {
        if (!(error instanceof NotAvailable)) {
          return Promise.reject(error);
        }

        return this.request(text).then(() => this.api.fetch(text));
      })
      .then(({ translation, quality }) => {
        if (quality < minimumQuality) {
          return Promise.reject(new QualityThresholdNotMet(text));
        }

        return translation;
      });
  }
}

/**
 * This error is used to indicate a translation was found, but its quality does
 * not meet a certain threshold. Do not change the name of this error.
 */
export class QualityThresholdNotMet extends Error {
  /**
   * @param {string} text
   */
  constructor(text) {
    super(
      `
The translation of ${text} does not meet the requested quality threshold.
    `.trim(),
    );

    this.text = text;
  }
}

/**
 * This error is used to indicate the batch service was called without any
 * texts to translate (it was empty). Do not change the name of this error.
 */
export class BatchIsEmpty extends Error {
  constructor() {
    super(
      `
Requested a batch translation, but there are no texts in the batch.
    `.trim(),
    );
  }
}