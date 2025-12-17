import React, { useState, useEffect, useMemo } from 'react';
import { VideoItem } from '../types';
import { MOCK_VIDEOS } from '../constants';
import { Play, Film, Loader2, AlertCircle, X, ExternalLink, Plus, Upload, Link as LinkIcon, FileVideo, Trash2, Search } from 'lucide-react';

// --- INDEXED DB UTILITIES ---
const DB_NAME = 'EduBridgeDB';
const STORE_NAME = 'videos';
const DB_VERSION = 1;

const initDB = (): Promise<IDBDatabase> => {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
       reject("IndexedDB not supported");
       return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
    request.onupgradeneeded = (event) => {
      const db = (event.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
  });
};

const saveVideoToDB = async (video: VideoItem, file?: File) => {
  try {
    const db = await initDB();
    return new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      
      const record = {
        ...video,
        fileBlob: file || null,
        url: file ? '' : video.url 
      };
      
      const req = store.put(record);
      
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      
      tx.onerror = () => {
        db.close();
        reject(tx.error);
      };
    });
  } catch (e) {
    console.error("Failed to save to DB", e);
  }
};

const getVideosFromDB = async (): Promise<VideoItem[]> => {
  try {
    const db = await initDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      
      req.onsuccess = () => {
        const records = req.result;
        const videos = records.map((rec: any) => {
          if (rec.fileBlob) {
            return {
              ...rec,
              url: URL.createObjectURL(rec.fileBlob)
            };
          }
          return rec;
        });
        resolve(videos);
      };
      
      req.onerror = () => reject(req.error);
      tx.oncomplete = () => db.close();
    });
  } catch (e) {
    console.warn("Could not load from DB", e);
    return [];
  }
};

const deleteVideoFromDB = async (id: string) => {
  try {
    const db = await initDB();
    return new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.delete(id);
      
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      
      tx.onerror = () => {
        db.close();
        reject(tx.error);
      };
    });
  } catch (e) {
    console.error("Error deleting from DB", e);
    throw e;
  }
};

// --- COMPONENTS ---

const getYoutubeId = (url: string) => {
  if (!url) return null;
  const regExp = /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|&v=)([^#&?]*).*/;
  const match = url.match(regExp);
  return (match && match[2].length === 11) ? match[2] : null;
};

interface VideoPlayerProps {
  video: VideoItem;
  onClose: () => void;
}

const VideoPlayer: React.FC<VideoPlayerProps> = ({ video, onClose }) => {
  const [isLoading, setIsLoading] = useState(true);
  const [hasError, setHasError] = useState(false);
  const youtubeId = getYoutubeId(video.url);

  useEffect(() => {
    setIsLoading(true);
    setHasError(false);
  }, [video.id]);

  if (hasError) {
    return (
      <div className="w-full h-full bg-slate-900 flex flex-col items-center justify-center text-slate-400 p-4 text-center">
        <AlertCircle size={32} className="mb-2 text-red-400" />
        <p className="font-medium text-white">Unable to play video</p>
        <p className="text-sm mb-4">The source might be unavailable.</p>
        <button 
          onClick={onClose}
          className="px-4 py-2 bg-slate-800 hover:bg-slate-700 rounded-lg text-sm transition-colors text-white"
        >
          Close Player
        </button>
      </div>
    );
  }

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const embedUrl = youtubeId 
    ? `https://www.youtube.com/embed/${youtubeId}?autoplay=1&playsinline=1&rel=0&controls=1&origin=${encodeURIComponent(origin)}`
    : '';

  return (
    <div className="relative w-full h-full bg-black group rounded-lg overflow-hidden">
      {isLoading && (
        <div className="absolute inset-0 flex items-center justify-center z-10 bg-slate-900/20 backdrop-blur-sm">
          <Loader2 className="w-8 h-8 text-white animate-spin" />
        </div>
      )}
      <button 
        onClick={onClose}
        className="absolute top-4 right-4 z-20 p-2 bg-black/60 hover:bg-black/80 text-white rounded-full backdrop-blur-sm transition-all opacity-0 group-hover:opacity-100 focus:opacity-100 shadow-lg border border-white/10"
        aria-label="Close video"
      >
        <X size={20} />
      </button>

      {youtubeId ? (
        <iframe 
          src={embedUrl}
          title={video.title}
          className="w-full h-full"
          frameBorder="0"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          referrerPolicy="strict-origin-when-cross-origin"
          allowFullScreen
          onLoad={() => setIsLoading(false)}
          onError={() => {
             console.error("YouTube Player Error");
             setHasError(true);
             setIsLoading(false);
          }}
        />
      ) : (
        <video 
          src={video.url} 
          controls 
          autoPlay 
          className="w-full h-full object-contain"
          onCanPlay={() => setIsLoading(false)}
          onError={() => {
             setHasError(true);
             setIsLoading(false);
          }}
        >
          Your browser does not support the video tag.
        </video>
      )}
    </div>
  );
};

interface UploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  onUpload: (video: VideoItem, file?: File) => void;
}

const UploadModal: React.FC<UploadModalProps> = ({ isOpen, onClose, onUpload }) => {
  const [activeTab, setActiveTab] = useState<'link' | 'file'>('link');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [topic, setTopic] = useState('');
  const [url, setUrl] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    
    let finalUrl = '';
    
    if (activeTab === 'link') {
      if (!url) { setIsSaving(false); return; }
      finalUrl = url;
    } else {
      if (!file) { setIsSaving(false); return; }
      finalUrl = URL.createObjectURL(file);
    }

    const newVideo: VideoItem = {
      id: Date.now().toString(),
      title: title || 'Untitled Video',
      description: description || 'Uploaded by Teacher',
      url: finalUrl,
      topic: topic || 'Custom Upload',
      isGenerated: false,
      thumbnail: '', 
    };

    await onUpload(newVideo, file || undefined);
    
    setIsSaving(false);
    setTitle('');
    setDescription('');
    setTopic('');
    setUrl('');
    setFile(null);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-fade-in">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex justify-between items-center bg-slate-50">
          <h3 className="font-bold text-slate-800 flex items-center gap-2">
            <Upload size={20} className="text-blue-600" />
            Upload Content
          </h3>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600">
            <X size={20} />
          </button>
        </div>
        
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="flex p-1 bg-slate-100 rounded-lg mb-4">
            <button
              type="button"
              onClick={() => setActiveTab('link')}
              className={`flex-1 py-2 text-sm font-medium rounded-md transition-all flex items-center justify-center gap-2 ${activeTab === 'link' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
            >
              <LinkIcon size={16} /> YouTube Link
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('file')}
              className={`flex-1 py-2 text-sm font-medium rounded-md transition-all flex items-center justify-center gap-2 ${activeTab === 'file' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
            >
              <FileVideo size={16} /> File Upload
            </button>
          </div>

          <div className="space-y-3">
             <div>
               <label className="block text-xs font-semibold text-slate-500 mb-1 uppercase">Title</label>
               <input 
                 required
                 type="text" 
                 value={title}
                 onChange={e => setTitle(e.target.value)}
                 className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-sm"
                 placeholder="e.g. Chapter 4 Review"
               />
             </div>
             
             <div>
               <label className="block text-xs font-semibold text-slate-500 mb-1 uppercase">Topic / Tag</label>
               <input 
                 type="text" 
                 value={topic}
                 onChange={e => setTopic(e.target.value)}
                 className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-sm"
                 placeholder="e.g. Biology"
               />
             </div>

             <div>
               <label className="block text-xs font-semibold text-slate-500 mb-1 uppercase">Description</label>
               <textarea 
                 value={description}
                 onChange={e => setDescription(e.target.value)}
                 className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-sm resize-none h-20"
                 placeholder="Short description for students..."
               />
             </div>

             {activeTab === 'link' ? (
               <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1 uppercase">Video URL</label>
                  <input 
                    required
                    type="url" 
                    value={url}
                    onChange={e => setUrl(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-sm"
                    placeholder="https://youtube.com/..."
                  />
               </div>
             ) : (
               <div>
                 <label className="block text-xs font-semibold text-slate-500 mb-1 uppercase">Video File</label>
                 <div className="border-2 border-dashed border-slate-300 rounded-lg p-6 text-center hover:bg-slate-50 transition-colors cursor-pointer relative">
                   <input 
                      type="file" 
                      accept="video/*"
                      required
                      onChange={e => setFile(e.target.files ? e.target.files[0] : null)}
                      className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                   />
                   <div className="flex flex-col items-center gap-2 pointer-events-none">
                     <Upload className="text-slate-400" />
                     <span className="text-sm text-slate-600 font-medium">
                       {file ? file.name : "Click to select video"}
                     </span>
                   </div>
                 </div>
                 <p className="text-[10px] text-slate-400 mt-1 text-center">Video will be stored locally in your browser.</p>
               </div>
             )}
          </div>

          <button
            type="submit"
            disabled={isSaving}
            className="w-full py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-bold shadow-md transition-colors mt-2 flex items-center justify-center gap-2"
          >
            {isSaving ? <Loader2 className="animate-spin" size={20} /> : "Add to Library"}
          </button>
        </form>
      </div>
    </div>
  );
}

interface VideosProps {
  onWatch?: (video: VideoItem) => void;
}

const Videos: React.FC<VideosProps> = ({ onWatch }) => {
  const [activeVideoId, setActiveVideoId] = useState<string | null>(null);
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  const [uploadedVideos, setUploadedVideos] = useState<VideoItem[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  
  useEffect(() => {
    getVideosFromDB().then(videos => {
      setUploadedVideos(videos);
    });
  }, []);

  const filteredVideos = useMemo(() => {
    const all = [...uploadedVideos, ...MOCK_VIDEOS];
    
    // Explicitly filter out Amazon Clone videos AND "To Do List" videos as requested
    const cleanList = all.filter(v => {
      const t = v.title.toLowerCase();
      return !t.includes('amazone clone') && 
             !t.includes('amazon clone') && 
             !t.includes('to do list') && 
             !t.includes('todo list') &&
             !t.includes('to do loist'); // Handling potential typo from request
    });

    if (!searchQuery.trim()) return cleanList;
    
    const query = searchQuery.toLowerCase();
    return cleanList.filter(v => 
      v.title.toLowerCase().includes(query) || 
      v.topic?.toLowerCase().includes(query) ||
      v.description?.toLowerCase().includes(query)
    );
  }, [uploadedVideos, searchQuery]);

  const handlePlay = (video: VideoItem) => {
    const youtubeId = getYoutubeId(video.url);
    if (youtubeId) {
      window.open(video.url, '_blank');
      if (onWatch) onWatch(video);
    } else {
      setActiveVideoId(video.id);
      if (onWatch) onWatch(video);
    }
  };

  const handleClosePlayer = () => {
    setActiveVideoId(null);
  };

  const handleUpload = async (newVideo: VideoItem, file?: File) => {
    await saveVideoToDB(newVideo, file);
    setUploadedVideos(prev => [newVideo, ...prev]);
  };

  const handleDelete = async (id: string, e: React.MouseEvent) => {
    // Stop propagation to prevent card click
    e.stopPropagation();
    e.preventDefault();
    
    if (confirm("Permanently delete this video?")) {
        // Optimistic update: remove from UI immediately
        setUploadedVideos(prev => prev.filter(v => v.id !== id));
        if (activeVideoId === id) setActiveVideoId(null);

        try {
          await deleteVideoFromDB(id);
        } catch (error) {
          console.error("Failed to delete from DB", error);
        }
    }
  };

  return (
    <div className="space-y-6 animate-fade-in pb-8">
      {/* Header & Controls */}
      <div className="flex flex-col gap-4">
        <div className="flex justify-between items-start">
           <div>
              <h2 className="text-2xl font-bold text-slate-800">Video Library</h2>
              <p className="text-slate-500 text-sm">Curated content & teacher uploads.</p>
           </div>
           
           <div className="flex items-center gap-2">
             <button 
               onClick={() => setIsUploadModalOpen(true)}
               className="px-4 py-2 bg-slate-900 text-white rounded-lg font-medium shadow-sm hover:bg-slate-800 transition-colors flex items-center gap-2 text-sm"
             >
               <Plus size={18} />
               <span className="hidden sm:inline">Upload Video</span>
               <span className="sm:hidden">Upload</span>
             </button>
           </div>
        </div>

        {/* Search Bar */}
        <div className="relative">
           <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
             <Search size={18} className="text-slate-400" />
           </div>
           <input
             type="text"
             value={searchQuery}
             onChange={(e) => setSearchQuery(e.target.value)}
             placeholder="Search by title, topic, or keyword..."
             className="w-full pl-10 pr-4 py-3 bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none text-sm shadow-sm transition-all"
           />
           {searchQuery && (
             <button 
               onClick={() => setSearchQuery('')}
               className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600"
             >
               <X size={16} />
             </button>
           )}
        </div>
      </div>

      <UploadModal 
        isOpen={isUploadModalOpen} 
        onClose={() => setIsUploadModalOpen(false)} 
        onUpload={handleUpload}
      />

      {/* Video Grid */}
      {filteredVideos.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredVideos.map((video) => {
            const isActive = activeVideoId === video.id;
            const isYoutube = !!getYoutubeId(video.url);
            const isUploaded = uploadedVideos.some(v => v.id === video.id);

            const gridClasses = isActive 
              ? 'col-span-1 md:col-span-2 lg:col-span-2 row-span-2 shadow-xl ring-2 ring-blue-100 z-10' 
              : 'hover:shadow-md active:scale-[0.98]';

            return (
              <div 
                key={video.id} 
                className={`bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden transition-all duration-300 ${gridClasses} group/card relative`}
              >
                {/* Delete Button - Placed directly on Card to avoid click propagation issues from inner content */}
                {isUploaded && !isActive && (
                  <button 
                    type="button"
                    onClick={(e) => handleDelete(video.id, e)}
                    className="absolute top-2 right-2 p-2 bg-red-600 text-white rounded-full shadow-lg hover:bg-red-700 transition-colors z-20"
                    title="Delete Video"
                  >
                    <Trash2 size={18} />
                  </button>
                )}

                <div className={`relative bg-slate-900 w-full aspect-video`}>
                   {isActive ? (
                      <VideoPlayer video={video} onClose={handleClosePlayer} />
                   ) : (
                     <div 
                       onClick={() => handlePlay(video)}
                       className="w-full h-full relative cursor-pointer group"
                     >
                       {video.thumbnail ? (
                         <img src={video.thumbnail} alt={video.title} className="w-full h-full object-cover" />
                       ) : (
                         <div className="w-full h-full bg-slate-800 flex items-center justify-center relative overflow-hidden">
                            <div className="absolute inset-0 opacity-20 bg-[radial-gradient(ellipse_at_top_right,_var(--tw-gradient-stops))] from-blue-400 via-slate-900 to-black"></div>
                            <Film className="text-slate-600 relative z-10" size={32} />
                         </div>
                       )}
                       
                       <div className="absolute inset-0 bg-black/20 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                          <div className="w-12 h-12 bg-white/90 rounded-full flex items-center justify-center shadow-lg transform scale-90 group-hover:scale-100 transition-transform">
                            {isYoutube ? (
                               <ExternalLink className="ml-0.5 text-slate-900" size={20} />
                            ) : (
                               <Play className="ml-1 text-slate-900" size={20} />
                            )}
                          </div>
                       </div>
    
                       <div className="absolute top-2 left-2 flex gap-2">
                          {video.topic && (
                            <span className="px-2 py-1 bg-black/60 backdrop-blur-md text-white text-[10px] font-bold rounded-md shadow-sm uppercase tracking-wider">
                              {video.topic}
                            </span>
                          )}
                          {isUploaded && (
                            <span className="px-2 py-1 bg-blue-600/90 backdrop-blur-md text-white text-[10px] font-bold rounded-md shadow-sm flex items-center gap-1">
                              Teacher
                            </span>
                          )}
                       </div>
                     </div>
                   )}
                </div>
                
                <div className={`p-4 ${isActive ? 'bg-slate-50 border-t border-slate-100' : ''}`}>
                  <h3 className={`font-bold text-slate-800 mb-1 leading-snug ${isActive ? 'text-lg' : 'line-clamp-2'}`}>{video.title}</h3>
                  <p className={`text-xs text-slate-500 ${isActive ? '' : 'line-clamp-2'}`}>{video.description}</p>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center py-20 text-slate-400">
          <Search size={48} className="mb-4 text-slate-200" />
          <p className="font-medium">No videos found matching "{searchQuery}"</p>
          <button 
            onClick={() => setSearchQuery('')}
            className="mt-2 text-sm text-blue-600 hover:underline"
          >
            Clear Search
          </button>
        </div>
      )}
    </div>
  );
};

export default Videos;